(function () {
  const ROOT = (window.BTE = window.BTE || {});

  const OBSERVER_CONFIG = {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["alt", "placeholder", "title", "aria-label", "value"],
  };

  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "CODE", "PRE", "TEXTAREA"]);
  const ATTRS = ["alt", "placeholder", "title", "aria-label", "value"];
  const AREA_PRIORITY = ["comments", "danmaku", "dynamic", "page"];
  const policy = ROOT.RegionPolicy;
  const regions = ROOT.Regions;
  const captionLines="[role=caption],.bpx-player-subtitle-item-text,.bpx-player-subtitle-main,.bpx-player-subtitle-line,.bpx-player-subtitle-content,.bili-subtitle-x-subtitle-panel-text,.bilibili-player-video-subtitle-item-text,.bpx-player-subtitle-item";
  const CREATOR_PRIORITY_SELECTORS = [
    ".data-card-name",
    ".data-card-name .name",
    ".ct-info-card .name",
    ".section.video .name",
    ".bcc-row .name",
  ];
  const inlineContainer = [
    "h1.video-title",".bili-video-card__info--tit a",".bili-video-card__info--tit",
    ".video-card .title a",".video-card .title",".video-page-card-small .title",
    ".video-title",".reply-content",".sub-reply-content",".desc-info-text",
    ".bili-dyn-rich-text",".article-holder p","#contents"
  ].join(",");
  const inlineRegions = new Set(["video","home","related","search","comments","replies","description","dynamic","article","collectionTitle"]);
  const TIME_PATTERNS = [
    /^\s*\d{1,2}:\d{2}(\s*\/\s*\d{1,2}:\d{2})?\s*$/,
    /^\s*\d{1,2}:\d{2}:\d{2}\s*$/,
    /^\s*\d+\s*(\u79d2|\u5206\u949f|\u5c0f\u65f6|min|mins|minute|minutes|hour|hours)\s*$/i,
    /^\s*\d{4}[-/.]\d{1,2}[-/.]\d{1,2}(\s+\d{1,2}:\d{2}(:\d{2})?)?\s*$/,
    /^\s*\d{1,2}[-/.]\d{1,2}([-.\/]\d{2,4})?(\s+\d{1,2}:\d{2}(:\d{2})?)?\s*$/,
  ];

  const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  const OWNED_SELECTOR = "[data-bte-owned],[data-extension-id],[data-extension-root],[data-vscid].vsc-controller,.vsc-controller,.immersive-translate-popup,[id^='immersive-translate'],[id^='__plasmo'],plasmo-csui,[id^='crx-'],[class^='bte-'],[id^='bte-'],[id^='slow-simmer'],[class^='slow-simmer'],[id^='tampermonkey'],[id^='monica-'],[id^='chatgpt-sidebar'],[id^='grammarly'],[data-grammarly-shadow-root],[class*='extension-toolbar'],[class*='extension-sidebar'],[id*='extension-root']";
  const DANMAKU_MIN_GAP_MS = 1000;
  const DANMAKU_MAX_WAIT_MS = 5000;
  const DANMAKU_MAX_BATCH = 60;
  const STRICT_ALLOWED_TAGS = new Set(["SPAN", "P", "A", "BUTTON", "LABEL", "H1", "H2", "H3", "LI", "DT", "DD"]);
  const INLINE_WRAP_TAGS = new Set(["SPAN", "A", "B", "I", "EM", "STRONG", "MARK", "FONT", "SMALL", "SUB", "SUP", "U", "BDI", "LABEL"]);

  function editableState(value) {
    if (value === null) return null;
    const v = String(value).toLowerCase();
    if (v === "" || v === "true" || v === "plaintext-only") return true;
    return v === "false" ? false : null;
  }

  function isFormControl(el) {
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toUpperCase();
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  }

  class DomTranslator {
    constructor(translationManager, settingsManager) {
      this.translationManager = translationManager;
      this.settingsManager = settingsManager;
      this.settings = null;
      this.running = false;
      this.observers = new Map();
      this.observedRoots = new WeakSet();
      this.lazyObserver = null;
      this.lazyObserved = new WeakSet();
      this.lazyElements = new Set();
      this.pendingNodes = new Set();
      this.flushScheduled = false;
      this.flushInProgress = false;
      this._activeDispatches = 0;
      this._maxConcurrentDispatches = 4;
      this.dispatchPending = false;
      this.textJobs = [];
      this.attrJobs = [];
      this.textState = new Map();
      this.attrState = new Map();
      this.commentPoll = null;
      this.rescanPoll = null;
      this.stylesInjected = false;
      const cores = (typeof navigator !== "undefined" && navigator.hardwareConcurrency) || 4;
      this.maxNodesPerFlush = cores <= 2 ? 70 : cores <= 4 ? 140 : cores <= 8 ? 200 : 260;
      this._aheadViewports = 2;
      this._flushDurationSamples = [];
      this.cleanupCounter = 0;
      this.spacingNodes = new Set();
      this.spacingParents = new Set();
      this.iframeOverlays = new Map();
      this.revision = 0;
      this.hoverTicket = 0;
      this.selection = new ROOT.SelectionTranslator(this);
      this.titleRequest = 0;
      this.hoverTimer = null;
      this.inlineOwners = new WeakMap();
      this.creatorLayoutReady = true;
      this.creatorGateTimer = null;
      this.creatorMutationCounter = 0;
      this.creatorGateLastCounter = 0;
      this.creatorStableTicks = 0;
      this.creatorGateStartedAt = 0;
      this.creatorGateUrl = "";
      this.handleMutations = this.handleMutations.bind(this);
      this.queueHover = this.queueHover.bind(this);
      this.hideHoverTip = this.hideHoverTip.bind(this);
      this.hoverTip = null;
      this.hoverBound = false;
      this.titleObserver = null;
      this.titleOriginal = "";
      this.titleInjected = "";
      this.walkTraits = null;
      this.creatorRoute = undefined;
      this.pageWork = 0;
      this.rescanWorkSeen = 0;
      this.rescanIdle = 0;
      this.danmakuJobs = [];
      this.danmakuBusy = false;
      this.danmakuTimer = null;
      this.danmakuSentAt = 0;
    }

    async initialize() {
      this.settings = await this.settingsManager.initialize();
      if (!this.nameUnsubscribe && typeof this.translationManager.onNameResolved === "function") {
        this.nameUnsubscribe = this.translationManager.onNameResolved((phrase) => this.refreshSource(phrase));
      }
      this.injectStyles();
    }

    updateSettings(nextSettings) {
      const old = this.settings;
      this.settings = nextSettings;
      if (!nextSettings.enabled || this.isRouteExcluded()) {
        this.stop({ restore: true });
        return;
      }
      if (!this.running) return this.start();
      this.syncHoverBinding();
      const contentKeys = ["targetLanguage","engine","glossary","packs","strictCreatorMode",
        "deepl","microsoft","youdao","papago","baidu","preferredEngines"];
      if (old?.learn?.properNouns!==nextSettings.learn?.properNouns || contentKeys.some(k => JSON.stringify(old?.[k]) !== JSON.stringify(nextSettings[k]))) {
        this.resetTranslation();
        return;
      }
      const changed = new Set(regions.keys.filter(k => {
        const group = regions.family(k);
        return old.regions[k] !== nextSettings.regions[k] ||
          (nextSettings.regions[k] === "both" && old.bilingual[group] !== nextSettings.bilingual[group]);
      }));
      if (changed.size) this.resetTranslation(changed);
    }

    routeChanged(settings) {
      if (!this.running) return this.updateSettings(settings);
      this.beginCreatorLayoutGate();
      this.resetTranslation();
    }

    resetTranslation(changed) {
      this.clearSuggestions();
      this.selection.close();
      this.cancelPreview?.();
      this.revision++;
      this.hideHoverTip();
      this.textJobs.length = this.attrJobs.length = this.danmakuJobs.length = 0;
      this.restoreOriginals(changed);
      this.queueFullRescan();
      this.translatePageTitle();
    }

    modeFor(key) {
      const mode = this.settings.regions[key];
      if (mode === "translated" || mode === "compare") return "off";
      if (mode !== "both") return null;
      return this.settings.bilingual?.[regions.family(key)] === "sideBySide" ? "sideBySide" : "stacked";
    }

    regionFor(el, text, attr) {
      const key = this.elementTraits(el).region;
      if(key==="suggestions" || key==="ads")return key;
      if(/^(?:订阅合集|已订阅合集|取消订阅合集|订阅本合集|收藏合集)$/.test(text.trim()) &&
        el.closest("button,[role=button],.video-pod__header,.video-pod__subscribe,.subscribe-btn,.subscribe,.collection-btn,[class*='subscribe-btn'],[class*='subscribeBtn']"))return "other";
      if(el.matches("button,[role=button],.toggle-btn,.desc-info-btn") && ["comments","replies","description"].includes(key))return "other";
      return this.isCreatorRoute() ? "creatorPages" : policy.refine(key, text, attr, el);
    }

    // A better translation became available for this text (an official name): show it.
    refreshSource(source) {
      if (!this.canRun()) return;
      this.textState.forEach((state, node) => {
        if (!node.isConnected || (state.original || "").trim() !== source) return;
        state.lastSource = "";
        this.processTextNode(node);
      });
    }

    queueFullRescan() {
      this.queueNode(document.body);
      const visit = (root, depth) => {
        root.querySelectorAll("*").forEach((el) => {
          if (el.shadowRoot && depth < 8) {
            this.observeRoot(el.shadowRoot);
            this.queueNode(el.shadowRoot);
            visit(el.shadowRoot, depth + 1);
          }
          if (el.tagName === "IFRAME") this.observeIFrame(el);
          if (el.tagName === "MICRO-APP") this.observeMicroApp(el);
        });
      };
      try {
        visit(document, 0);
      } catch (_error) {
      }
      this.observeMicroApps();
      try {
        const app = document.getElementById("commentapp");
        const biliComments =
          (app ? app.querySelector("bili-comments") : null) || document.querySelector("bili-comments");
        if (biliComments) this.queueNode(biliComments.shadowRoot || biliComments);
      } catch (_error) {
      }
    }

    isCreatorRoute() {
      if (this.creatorRoute === undefined) {
        this.creatorRoute = (location.hostname || "") === "member.bilibili.com";
      }
      return this.creatorRoute;
    }

    isRouteExcluded() {
      if (!this.isCreatorRoute()) return false;
      return !(this.settings && this.settings.areas && this.settings.areas.creatorPages);
    }

    isStrictCreatorMode() {
      return this.isCreatorRoute() && this.settings?.areas?.creatorPages && this.settings?.strictCreatorMode;
    }

    resetCreatorGateState() {
      this.creatorMutationCounter = 0;
      this.creatorGateLastCounter = 0;
      this.creatorStableTicks = 0;
      this.creatorGateStartedAt = Date.now();
    }

    clearCreatorGateTimer() {
      if (this.creatorGateTimer) {
        clearTimeout(this.creatorGateTimer);
        this.creatorGateTimer = null;
      }
    }

    beginCreatorLayoutGate() {
      if (!this.isCreatorRoute()) {
        this.creatorLayoutReady = true;
        this.creatorGateUrl = "";
        this.clearCreatorGateTimer();
        return;
      }
      const currentUrl = location.href;
      if (!this.running) return;
      this.creatorLayoutReady = false;
      this.creatorGateUrl = currentUrl;
      this.clearCreatorGateTimer();
      this.resetCreatorGateState();

      const settleCheck = () => {
        if (!this.running || !this.isCreatorRoute()) {
          this.creatorLayoutReady = true;
          this.clearCreatorGateTimer();
          return;
        }
        const hasLayoutRoots = !!document.querySelector("micro-app, micro-app-body, .microapp-container");
        if (!hasLayoutRoots) {
          this.creatorLayoutReady = true;
          this.clearCreatorGateTimer();
          return;
        }
        const delta = this.creatorMutationCounter - this.creatorGateLastCounter;
        this.creatorGateLastCounter = this.creatorMutationCounter;
        if (delta <= 2) {
          this.creatorStableTicks += 1;
        } else {
          this.creatorStableTicks = 0;
        }
        const elapsed = Date.now() - this.creatorGateStartedAt;
        if (this.creatorStableTicks >= 2 || elapsed > 4500) {
          this.creatorLayoutReady = true;
          this.clearCreatorGateTimer();
          this.observeMicroApps();
          this.queueCreatorMicroRoots();
          return;
        }
        this.creatorGateTimer = setTimeout(settleCheck, 350);
      };

      this.creatorGateTimer = setTimeout(settleCheck, 700);
    }

    canRun() {
      if (!this.settings || !this.settings.enabled || this.isRouteExcluded() || !this.running) {
        return false;
      }
      return true;
    }

    start() {
      if (!this.settings || !this.settings.enabled || this.isRouteExcluded()) {
        return;
      }
      if (this.running) return;
      this.running = true;
      this.setupLazyObserver();
      this.syncHoverBinding();
      this.observeRoot(document.body);
      document.querySelectorAll("*").forEach((el) => {
        if (el.shadowRoot) {
          this.observeRoot(el.shadowRoot);
        }
        if (el.tagName === "IFRAME") {
          this.observeIFrame(el);
        }
        if (el.tagName === "MICRO-APP") {
          this.observeMicroApp(el);
        }
      });
      this.observeMicroApps();
      this.beginCreatorLayoutGate();
      this.queueNode(document.body);
      this.startCommentsPoll();
      this.startRescanPoll();
      this.observePageTitle();
      this.translatePageTitle();
    }

    setupLazyObserver() {
      if (this.lazyObserver || typeof IntersectionObserver === "undefined") return;
      const vh = window.innerHeight || 800;
      const aheadPx = Math.round(vh * this._aheadViewports);
      const triggerPx = Math.max(Math.round(vh * 0.5), Math.round(aheadPx * 0.5));
      const rootMargin = `${Math.round(vh * 0.5)}px 0px ${triggerPx}px 0px`;
      this.lazyObserver = new IntersectionObserver(
        (entries) => {
          if (!this.canRun()) return;
          if (entries.some((entry) => entry.isIntersecting)) this.releaseLazyNearViewport();
        },
        { rootMargin }
      );
    }

    // Releases everything in the look-ahead zone at once: one request per stretch of scrolling.
    releaseLazyNearViewport() {
      const vh = window.innerHeight || 800;
      const aheadPx = vh * (this._aheadViewports || 1);
      this.lazyElements.forEach((element) => {
        if (!element.isConnected) {
          this.unobserveLazy(element);
          return;
        }
        const rect = element.getBoundingClientRect();
        if ((rect.width || rect.height) && rect.bottom >= -vh && rect.top <= vh + aheadPx) {
          this.unobserveLazy(element);
          this.queueNode(element);
        }
      });
    }

    unobserveLazy(element) {
      try {
        this.lazyObserver.unobserve(element);
      } catch (_error) {
      }
      this.lazyObserved.delete(element);
      this.lazyElements.delete(element);
    }

    previewBox(el,text,side) {
      const box=document.createElement("div");
      box.dataset.bteOwned="1";box.className="bte-preview";box.textContent=text;
      (document.fullscreenElement||document.body).appendChild(box);
      if(side)return box;
      const r=el.getBoundingClientRect();
      box.style.left=Math.max(4,Math.min(innerWidth-box.offsetWidth-4,r.left))+"px";
      box.style.top=Math.max(4,Math.min(innerHeight-box.offsetHeight-4,r.top-box.offsetHeight-6))+"px";
      return box;
    }

    bindInput(active) {
      this.cancelPreview?.();
      this.inputHooks?.abort();
      if(!active)return;
      const hooks=this.inputHooks=new AbortController();
      const options={capture:true,signal:hooks.signal};
      let timer,box,serial=0;
      const cancel=this.cancelPreview=()=>{serial++;clearTimeout(timer);box?.remove();};
      for(const name of ["scroll","focusout","compositionstart","submit"])document.addEventListener(name,cancel,options);
      document.addEventListener("input",event=>{
        cancel();
        const el=event.composedPath()[0];
        if(!event.isTrusted||event.isComposing||!el?.matches||event.composedPath().some(n=>n.matches?.(OWNED_SELECTOR)))return;
        if(!el.matches("input.nav-search-input,input.search-input,input.search-input-el,input[type=search],input.bpx-player-dm-input,textarea.reply-box-textarea,.reply-box-warp [contenteditable=true],.reply-box textarea,bili-comment-box textarea,[contenteditable=true]"))return;
        if(el.isContentEditable && !el.closest(".reply-box,.reply-box-warp,.comment-input") && !el.getRootNode().host?.matches("bili-comment-box,bili-comment-rich-textarea,bili-comment-textarea"))return;
        if(el.matches("input") && !["search","text"].includes(el.type) || /pass|secret|otp|credit|card|token|email|tel/i.test([el.name,el.id,el.autocomplete].join(" ")))return;
        const read=()=>String(el.value??el.innerText??"").trim();
        const text=read(), ticket=serial;
        if(!text||text.length>800||!/[㐀-鿿]/.test(text))return;
        const valid=()=>serial===ticket && el.isConnected && read()===text && this.canRun();
        timer=setTimeout(async()=>{
          if(!valid())return;
          const [out]=await this.translationManager.translateMany([text],{area:"inputPreview",region:"inputPreview",valid,scope:ticket,priority:30}).catch(()=>[]);
          if(valid()&&out?.translation)box=this.previewBox(el,out.translation,false);
        },650);
      },options);
    }

    clearSuggestions(){
      this.suggestions?.forEach(entry=>entry.box?.remove());
      this.suggestions?.clear();
      this.suggestionHooks?.abort();this.suggestionHooks=null;
    }
    cleanSuggestions(){
      this.suggestions?.forEach((entry,el)=>{
        const r=el.getBoundingClientRect();
        if(!el.isConnected||el.textContent.trim()!==entry.text||!el.getClientRects().length||
           (entry.box && (Math.abs(parseFloat(entry.box.style.top)-r.top)>1 || Math.abs(parseFloat(entry.box.style.left)-r.left)>1))){
          this.suggestions.delete(el);entry.box?.remove();
        }
      });
    }
    activeSearch() {
      const field=document.activeElement;
      return !!(field?.matches?.("input.nav-search-input,input.search-input,input.search-input-el,input[type=search],.bili-header input[type=text],.search-input input") && field.value.trim());
    }
    previewSuggestion(el){
      if(!this.activeSearch() || this.settings.regions.suggestions!=="translated" || el.closest(".trending-item,.histories,.search-history-item,.trending,.hot-search"))return;
      const row=el.closest(".suggest-item,.suggestion-item,.trending-item,.suggest-item-wrap,li,[role=option]")||el;
      const text=row.textContent.trim();
      if(!text||text.length>180||this.shouldSkipText(text,row)||!row.getClientRects().length)return;
      this.suggestions ||= new Map();
      if(!this.suggestionHooks){
        const hooks=this.suggestionHooks=new AbortController();
        const clear=()=>this.clearSuggestions();
        for(const name of ["scroll","resize","input","focusout"])window.addEventListener(name,clear,{capture:true,signal:hooks.signal});
      }
      const prev=this.suggestions.get(row);
      if(prev?.text===text)return;
      prev?.box?.remove();
      const entry={text};
      this.suggestions.set(row,entry);
      const valid=()=>this.activeSearch() && this.suggestions.get(row)===entry && row.isConnected && row.textContent.trim()===text && !!row.getClientRects().length;
      setTimeout(async()=>{
        if(!valid())return;
        const [out]=await this.translationManager.translateMany([text],{area:"page",region:"suggestions",targetLanguage:this.targetLocale(),valid}).catch(()=>[]);
        if(valid()&&out?.translation){
          // Keep the native query and click target intact. Clip each overlay to
          // its own row instead of stacking floating cards beside the list.
          const r=row.getBoundingClientRect();
          if(r.width<24 || r.height<12 || r.top<0 || r.bottom>innerHeight)return;
          let bg=row, color;
          while(bg){
            color=getComputedStyle(bg).backgroundColor;
            if(color && !["transparent","rgba(0, 0, 0, 0)"].includes(color))break;
            bg=bg.parentElement;
          }
          const style=getComputedStyle(row);
          const box=entry.box=this.previewBox(row,out.translation,true);
          Object.assign(box.style,{left:r.left+"px",top:r.top+"px",width:r.width+"px",
            height:r.height+"px",maxWidth:"none",boxSizing:"border-box",borderRadius:"0",
            background:bg?color:"Canvas",color:style.color,font:style.font,
            lineHeight:r.height+"px",padding:"0 "+style.paddingRight+" 0 "+style.paddingLeft,
            whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"});
        }
      },160);
    }

    // A subtitle can be pointer-transparent. Hit-test only inside the player
    // and never change its pointer events or intercept playback clicks.
    bindCaptionHover(active) {
      this.captionHooks?.abort();
      this.captionHooks=null;
      this.captionTarget=null;
      if(!active)return;
      const hooks=this.captionHooks=new AbortController();
      let last=-Infinity;
      document.addEventListener("pointermove",e=>{
        if(e.timeStamp-last<50)return;
        last=e.timeStamp;
        const player=e.target?.closest?.("#bilibili-player,.bpx-player-container,.bpx-player-video-area,.bilibili-player");
        const target=(player && [...player.querySelectorAll(captionLines)].find(line=>{
          const r=line.getBoundingClientRect();
          return r.width && r.height && e.clientX>=r.left && e.clientX<=r.right &&
            e.clientY>=r.top && e.clientY<=r.bottom && line.textContent.trim();
        })) || null;
        if(target===this.captionTarget)return;
        if(this.captionTarget)this.hideHoverTip();
        this.captionTarget=target;
        if(target && this.hoverTipFor!==target)this.queueHover({target});
      },{capture:true,passive:true,signal:hooks.signal});
    }

    async hoverCaption(el) {
      const text=el.textContent.trim(), ticket=this.hoverTicket;
      const mode=this.settings.regions.captions;
      if(!text || !["hover","compare"].includes(mode))return;
      const valid=()=>el.isConnected && this.canRun() && ticket===this.hoverTicket &&
        this.settings.regions.captions===mode && el.textContent.trim()===text;
      let value;
      if(mode==="compare")value=ROOT.captionOriginalFor?.(el);
      else {
        const [out]=await this.translationManager.translateMany([text],{
          area:"captions",region:"captions",targetLanguage:this.targetLocale(),priority:30,valid
        }).catch(()=>[]);
        value=out?.translation;
      }
      if(!value || !valid())return;
      this.showHoverTip(el,value);
      const observer=this.captionObserver=new MutationObserver(()=>{
        if(!valid())this.hideHoverTip();
      });
      observer.observe(el.parentElement||el,{subtree:true,childList:true,characterData:true});
    }

    syncHoverBinding() {
      this.bindCaptionHover(["hover","compare"].includes(this.settings.regions.captions));
      this.selection.bind(this.settings.selectionEnabled);
      this.bindInput(this.settings.regions.inputPreview==="translated");
      const want = Object.values(this.settings.regions).includes("both") || Object.values(this.settings.regions).includes("compare") || Object.values(this.settings.regions).includes("hover");
      if (want && !this.hoverBound) {
        document.addEventListener("mouseover", this.queueHover, { passive: true, capture: true });
        document.addEventListener("scroll", this.hideHoverTip, { passive: true, capture: true });
        document.addEventListener("mouseout", this.hideHoverTip, { passive: true, capture: true });
        this.hoverBound = true;
        this.observers.forEach((_,root)=>this.shadowHover(root,true));
      } else if (!want && this.hoverBound) {
        document.removeEventListener("mouseover", this.queueHover, { capture: true });
        document.removeEventListener("scroll", this.hideHoverTip, { capture: true });
        document.removeEventListener("mouseout", this.hideHoverTip, { capture: true });
        this.hoverBound = false;
        this.observers.forEach((_,root)=>this.shadowHover(root,false));
      }
      if (!want && this.hoverTip) {
        this.hoverTip.remove();
        this.hoverTip = null;
        this.hoverTipFor = null;
      }
    }

    // Hover-only never mutates page text, and an old response cannot reopen a dismissed tooltip.
    shadowHover(root,enable){
      if(!root?.host)return;
      // Moving between siblings in one shadow tree can be invisible to document.
      const bind=enable?"addEventListener":"removeEventListener";
      root[bind]("mouseover",this.queueHover,true);
      root[bind]("mouseout",this.hideHoverTip,true);
      root[bind]("scroll",this.hideHoverTip,true);
    }

    async hoverComment(el,area){
      const root=el.closest(".reply-content,.sub-reply-content,.comment-content,.bili-rich-text,#contents,bili-rich-text") || el;
      if(root.matches?.("bili-comments,bili-comment-thread-renderer,bili-comment-replies-renderer,.reply-list,.sub-reply-list,.comment-list,.comment-container,#commentapp"))return;
      const tree=root.shadowRoot || root;
      const walker=document.createTreeWalker(tree,NodeFilter.SHOW_TEXT);
      const mode=this.settings.regions[area],parts=[],seen=new Set(),snapshot=[];
      let translated=false;
      for(let i=0;i<256;i++){
        const node=walker.nextNode();if(!node)break;
        const parent=node.parentElement;
        if(!parent || this.spacingNodes?.has(node) || this.shouldSkipElement(parent) || this.elementTraits(parent).region!==area)continue;
        const head=this.inlineOwners.get(node)||node;
        const state=this.textState.get(head);
        snapshot.push([node,node.nodeValue]);
        if(seen.has(head))continue;
        seen.add(head);
        if(mode==="compare"){
          if(state?.applied && state.region===area && head.nodeValue===state.injectedValue){
            translated=true;
            parts.push(state.bundle?.parts.map(p=>p.raw).join("") ?? state.original);
          }else parts.push(node.nodeValue);
        }else parts.push(node.nodeValue);
      }
      const source=parts.join("").trim();
      if(!source)return;
      if(mode==="compare")return translated && this.showHoverTip(root,source);
      if(this.shouldSkipText(source,root))return;
      const ticket=this.hoverTicket;
      const valid=()=>this.canRun() && ticket===this.hoverTicket && root.isConnected &&
        this.settings.regions[area]===mode && snapshot.every(([n,v])=>n.isConnected && n.nodeValue===v && tree.contains(n));
      try{
        const [out]=await this.translationManager.translateMany([source],{
          region:area,area:"comments",priority:30,targetLanguage:this.targetLocale(),valid,scope:ticket
        });
        if(valid() && out?.translation)this.showHoverTip(root,out.translation);
      }catch(error){if(valid())console.warn("BTE comment hover",error);}
    }

    queueHover(event) {
      // composedPath() is empty after dispatch. Keep the actual inner target.
      const target=event.composedPath?.()[0] || event.target;
      if(!target || this.lastOver===event)return;
      this.lastOver=event;
      clearTimeout(this.leaveTimer);
      clearTimeout(this.hoverTimer);
      const ticket=++this.hoverTicket;
      this.hoverTimer=setTimeout(()=>{
        if(this.hoverBound && ticket===this.hoverTicket && target.isConnected)this.handleHover({target});
      },350);
    }

    handleHover(event) {
      const target=event.composedPath?.()[0]||event.target;
      if(this.hoverTipFor && !this.hoverTipFor.contains(target) && target?.closest?.(".user-card,.bili-user-profile-view,.user-card-wrap,.bili-popover") && !target.closest(".username,.user-name,.up-name,#user-name,.nickname") ) {
        clearTimeout(this.leaveTimer); return;
      }
      this.hideHoverTip();
      if (!this.canRun()) return;
      let el = event.composedPath?.()[0] || event.target;
      if(!el?.closest || this.elementTraits(el).owned)return;
      const line=el.closest(captionLines);
      if(line && ["hover","compare"].includes(this.settings.regions.captions))return this.hoverCaption(line);
      const section=this.elementTraits(el).region;
      if(["comments","replies"].includes(section) && ["hover","compare"].includes(this.settings.regions[section])){
        if(this.shouldSkipElement(el))return;
        return this.hoverComment(el,section);
      }
      const card=el.closest(".bili-video-card,.video-page-card-small,.feed-card,.video-card");
      if(card && !el.textContent.trim() && el.matches("a,.cover-mask,.mask")) el=card.querySelector(".bili-video-card__info--tit,.title,h3")||el;
      // Match the owning text node even when the event lands on a badge or a nested link.
      const identity=el.closest(".user-name,.username,.user-name-text,.nickname,.up-name,#user-name,.bili-video-card__info--author,bili-comment-user-info");
      const root=identity || el;
      const area=this.elementTraits(root).region;
      if(this.settings.regions[area]==="compare"){
        const walker=document.createTreeWalker(root.shadowRoot||root,NodeFilter.SHOW_TEXT);
        for(let i=0;i<48;i++){
          const text=walker.nextNode();if(!text)break;
          const st=this.textState.get(this.inlineOwners.get(text)||text);
          if(st?.region===area && st.applied && st.lastMode==="off" && (st.bundle || st.injectedValue===text.nodeValue)){
            el=text.parentElement;break;
          }
        }
      }
      const nested=el.querySelector?.("span,em,strong,b,mark");
      if(nested && !Array.from(el.childNodes).some(n=>n.nodeType===3&&n.nodeValue.trim()) &&
         this.elementTraits(nested).region===this.elementTraits(el).region)el=nested;
      const node=Array.from(el.childNodes).find(n=>n.nodeType===3 && this.textState.has(this.inlineOwners.get(n)||n));
      const state=this.textState.get(this.inlineOwners.get(node)||node);
      if(state?.applied && state.widthObserver && state.injectedValue.trim()!==state.translation)
        return this.showHoverTip(el,state.translation);
      if(state?.applied && state.lastMode!=="off") {
        const parent=state.bundle?.root||el;
        if([parent,parent.parentElement,parent.parentElement?.parentElement].some(n=>n && (n.scrollHeight>n.clientHeight+1 || n.scrollWidth>n.clientWidth+1) && n.clientHeight>0))
          return this.showHoverTip(parent,state.lastSource+"\n"+state.translation);
      }
      if (el?.nodeType !== Node.ELEMENT_NODE) return;
      const traits = this.elementTraits(el);
      if (traits.owned || traits.editable || SKIP_TAGS.has(el.tagName)) return;
      const original = this.settings.regions[state?.region || this.regionFor(el,el.textContent)]==="compare" && (state?.bundle?.source || (state?.applied && state.lastSource) || this.originalShownFor(el));
      if (original) {
        const box=el.closest("h1,h3,.title,.video-title,.bili-video-card__info--tit")||el;
        const clipped=[el,box].some(n=>n.clientWidth && (n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1));
        return this.showHoverTip(el,clipped ? (state?.translation||el.textContent)+"\n"+original : original);
      }
      const bucket=this.attrState.get(el);
      for(const attr of ["title","aria-label","alt","placeholder"]){
        if(bucket?.applied[attr] && this.settings.regions[bucket.regions[attr]]==="compare" &&
           el.getAttribute(attr)===bucket.applied[attr])return this.showHoverTip(el,bucket.original[attr]);
      }
      const candidates = [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE)
        .map(n => [n.nodeValue.trim(), null]);
      for (const attr of ["title","aria-label","alt"]) {
        const value = el.getAttribute(attr);
        if (value) candidates.push([value, attr]);
      }
      for (const [text, attr] of candidates) {
        const key = this.regionFor(el, text, attr);
        if (this.settings.regions[key] !== "hover" || !text) continue;
        const local = this.localTime(key, text);
        if (!local && this.shouldSkipText(text, el)) continue;
        const ticket = this.hoverTicket;
        (async () => {
          if (!el.isConnected || this.hoverTicket !== ticket) return;
          try {
            const translated = local || (await this.translationManager.translateMany([text], {
              targetLanguage:this.targetLocale(), area:regions.family(key), priority:30, region:key, scope:ticket,
              valid: () => this.hoverTicket === ticket && el.isConnected,
            }))[0]?.translation;
            const live = attr ? el.getAttribute(attr) === text : [...el.childNodes].some(n => n.nodeValue?.trim() === text);
            if (live && el.isConnected && translated && this.hoverTicket === ticket) this.showHoverTip(el, translated);
          } catch (error) { console.warn("BTE hover", error); }
        })();
        return;
      }
    }

    originalShownFor(el) {
      const owner = this.inlineOwners.get(el.firstChild);
      const group = this.textState.get(owner);
      if (group?.applied && group.lastMode === "off" && group.bundle) return group.bundle.source;
      const parts = [];
      el.childNodes.forEach((n) => {
        if (n.nodeType !== Node.TEXT_NODE) return;
        const st = this.textState.get(n);
        if (st && st.applied && st.original && (n.nodeValue || "").trim() !== st.original.trim()) parts.push(st.original.trim());
      });
      if (parts.length) return parts.join(" ");
      return typeof ROOT.captionOriginalFor === "function" ? ROOT.captionOriginalFor(el) : null;
    }

    showHoverTip(el, text) {
      if (!this.hoverTip) {
        const tip = document.createElement("div");
        tip.setAttribute("data-bte-owned", "1");
        tip.className = "bte-hover-tip";
        this.hoverTip = tip;
      }
      const tip = this.hoverTip;
      const title=el.closest("[title]");
      if(this.nativeTitle && this.nativeTitle[0]!==title)this.restoreNativeTitle();
      if(title?.title && !this.nativeTitle){
        this.nativeTitle=[title,title.title];
        title.setAttribute("title","");
      }
      // In fullscreen only the fullscreen element is drawn.
      const host = document.fullscreenElement || document.body || document.documentElement;
      if (tip.parentNode !== host) host.appendChild(tip);
      if (this.hoverTipFor === el && tip.style.display === "block" && tip.textContent === text) return;
      this.hoverTipFor = el;
      tip.textContent = text;
      const rect = el.getBoundingClientRect();
      const vw = window.innerWidth || 1024;
      tip.style.left = `${Math.max(6, Math.min(rect.left, vw - 330))}px`;
      tip.style.display="block";
      const above=rect.top-tip.offsetHeight-8;
      tip.style.top=(above>=6 && (["username","uploader"].includes(this.regionFor(el,"")) || rect.bottom+tip.offsetHeight+6>innerHeight)
        ? above : Math.max(6,Math.min(rect.bottom+6,innerHeight-tip.offsetHeight-6)))+"px";
    }

    restoreNativeTitle() {
      if(!this.nativeTitle)return;
      const [el,title]=this.nativeTitle;
      this.nativeTitle=null;
      if(el.getAttribute("title")==="")el.title=title;
    }

    hideHoverTip(event) {
      clearTimeout(this.leaveTimer);
      if(event?.type==="mouseout" && this.hoverTipFor && ["username","uploader"].includes(this.regionFor(this.hoverTipFor,"")) && event.relatedTarget){
        this.leaveTimer=setTimeout(()=>this.hideHoverTip(),450);return;
      }
      this.restoreNativeTitle();
      this.captionObserver?.disconnect();
      this.captionObserver=null;
      this.captionTarget=null;
      this.lastOver=null;
      this.hoverTicket++;
      clearTimeout(this.hoverTimer);
      this.hoverTipFor = null;
      if (this.hoverTip) this.hoverTip.style.display = "none";
    }

    observeLazy(element) {
      if (!this.lazyObserver || !element || element.nodeType !== Node.ELEMENT_NODE) return;
      if (this.lazyObserved.has(element)) return;
      this.lazyObserved.add(element);
      this.lazyElements.add(element);
      try {
        this.lazyObserver.observe(element);
      } catch (_error) {
        this.lazyObserved.delete(element);
        this.lazyElements.delete(element);
      }
    }

    stop(options) {
      const restore = !!options?.restore;
      this.running = false;
      this.clearSuggestions();
      this.selection.bind(false);
      this.bindInput(false);
      this.bindCaptionHover(false);
      this.revision++;
      this.hideHoverTip();
      this.observers.forEach((observer,root) => {this.shadowHover(root,false);observer.disconnect();});
      this.observers.clear();
      this.observedRoots = new WeakSet();
      if (this.lazyObserver) {
        this.lazyObserver.disconnect();
        this.lazyObserver = null;
      }
      this.lazyObserved = new WeakSet();
      this.lazyElements.clear();
      if (this.hoverBound) {
        document.removeEventListener("mouseover", this.queueHover, { capture: true });
        document.removeEventListener("scroll", this.hideHoverTip, { capture: true });
        document.removeEventListener("mouseout", this.hideHoverTip, { capture: true });
        this.hoverBound = false;
        this.observers.forEach((_,root)=>this.shadowHover(root,false));
      }
      if (this.hoverTip) {
        this.hoverTip.remove();
        this.hoverTip = null;
      }
      this.pendingNodes.clear();
      this.flushScheduled = false;
      this.dispatchPending = false;
      this.textJobs = [];
      this.attrJobs = [];
      this.danmakuJobs = [];
      if (this.danmakuTimer) {
        clearTimeout(this.danmakuTimer);
        this.danmakuTimer = null;
      }
      if (this.commentPoll) {
        clearInterval(this.commentPoll);
        this.commentPoll = null;
      }
      if (this.rescanPoll) {
        clearTimeout(this.rescanPoll);
        this.rescanPoll = null;
      }
      this.clearCreatorGateTimer();
      this.creatorLayoutReady = true;
      this.creatorGateUrl = "";
      if (this.titleObserver) {
        this.titleObserver.disconnect();
        this.titleObserver = null;
      }
      if (restore) {
        this.restoreOriginals();
      }
    }

    restoreOriginals(changed) {
      this.titleRequest++;
      if (!changed || changed.has("tab")) {
        if (this.titleOriginal && document.title === this.titleInjected) document.title = this.titleOriginal;
        this.titleOriginal = "";
        this.titleInjected = "";
      }
      this.spacingNodes.forEach((node) => {
        if (node && node.isConnected) {
          node.remove();
        }
      });
      this.spacingNodes.clear();
      this.spacingParents.clear();
      this.iframeOverlays.forEach((overlay) => {
        if (overlay && overlay.isConnected) {
          overlay.remove();
        }
      });
      this.iframeOverlays.clear();
      // A single toggle must not flash unrelated text or bill the provider for it again.
      this.textState.forEach((state, node) => {
        if (changed && state.applied && !changed.has(state.region) && node.isConnected) {
          if (!state.bundle) this.recordSpacingParent(node);
          return;
        }
        this.restoreText(node,state);
        this.textState.delete(node);
      });
      this.attrState.forEach((bucket, element) => {
        if (changed && element.isConnected) {
          bucket.inflight = {};
          for (const attr of Object.keys(bucket.applied)) {
            if (!bucket.applied[attr] || !changed.has(bucket.regions[attr])) continue;
            if (element.getAttribute(attr) === bucket.applied[attr]) element.setAttribute(attr, bucket.original[attr]);
            bucket.applied[attr] = "";
          }
          return;
        }
        for (const attr of Object.keys(bucket.applied)) {
          if (bucket.applied[attr] && element.getAttribute(attr) === bucket.applied[attr]) {
            element.setAttribute(attr, bucket.original[attr]);
          }
        }
        this.attrState.delete(element);
      });
    }

    restoreText(node, state) {
      this.removeBilingualNode(state);
      if (state.bundle) {
        for (const part of state.bundle.parts) {
          this.inlineOwners.delete(part.node);
          if (part.node.nodeValue === part.rendered) part.node.nodeValue = part.raw;
        }
        state.bundle = null;
      } else if (state.applied && node.nodeValue === state.injectedValue) node.nodeValue = state.original;
      state.requestId++;
      state.applied = false;
      state.widthObserver?.disconnect();
      state.injectedValue = state.inflightSig = state.lastSource = "";
    }

    startCommentsPoll() {
      // Watch for a late shadow root. Observers handle messages inside a known tree.
      clearInterval(this.commentPoll);
      this.commentPoll = setInterval(() => {
        if (!this.canRun() || document.hidden) return;
        const root = document.querySelector("bili-comments")?.shadowRoot;
        if (root && !this.observedRoots.has(root)) this.observeRoot(root);
      }, 1200);
    }

    startRescanPoll() {
      if (this.rescanPoll) {
        clearTimeout(this.rescanPoll);
      }
      const baseMs = this.isCreatorRoute() ? 1200 : 2800;
      this.rescanIdle = 0;
      this.rescanWorkSeen = this.pageWork;
      const schedule = () => {
        this.rescanPoll = setTimeout(() => {
          rescan();
          schedule();
        }, baseMs * Math.min(8, 2 ** this.rescanIdle));
      };
      const rescan = () => {
        if (!this.canRun() || document.hidden) return;
        this.rescanIdle = this.pageWork === this.rescanWorkSeen ? this.rescanIdle + 1 : 0;
        this.rescanWorkSeen = this.pageWork;
        this.queueNode(document.body);
        this.observeMicroApps();
        const app = document.getElementById("commentapp");
        const biliComments = app ? app.querySelector("bili-comments") : null;
        if (biliComments) {
          this.queueNode(biliComments.shadowRoot || biliComments);
        }

      };
      schedule();
    }

    notePageWork(area) {
      if (area !== "danmaku") this.pageWork += 1;
    }

    observePageTitle() {
      if (this.titleObserver) {
        this.titleObserver.disconnect();
        this.titleObserver = null;
      }
      const titleEl = document.querySelector("title");
      if (!titleEl) return;
      this.titleObserver = new MutationObserver(() => {
        if (!this.canRun()) return;
        const current = document.title;
        if (current === this.titleInjected || current === this.titleOriginal) return;
        this.titleOriginal = current;
        this.titleInjected = "";
        this.translatePageTitle();
      });
      this.titleObserver.observe(titleEl, { childList: true, characterData: true, subtree: true });
    }

    translatePageTitle() {
      if (!this.canRun()) return;
      if (this.settings.regions.tab !== "translated") return;
      if (!this.titleOriginal) {
        const current = document.title;
        if (!current || !current.trim()) return;
        this.titleOriginal = current;
      }
      const source = this.titleOriginal;
      if (!source || !source.trim()) return;
      if (document.title === this.titleInjected && this.titleInjected) return;
      const request = ++this.titleRequest;
      this.translationManager
        .translateMany([source], {
          valid: () => request === this.titleRequest && this.canRun() && document.title === source,
          targetLanguage: this.settings?.targetLanguage || "en",
          area: "page", region:"tab", scope:request,
        })
        .then(([result]) => {
          if (!this.canRun() || request !== this.titleRequest || document.title !== source) return;
          const translated = result?.translation || null;
          if (!translated || translated === source) return;
          this.titleInjected = translated;
          document.title = translated;
        })
        .catch(() => {});
    }

    observeRoot(root) {
      if (!root || this.observedRoots.has(root)) return;
      this.observedRoots.add(root);
      if(this.hoverBound)this.shadowHover(root,true);
      this.pageWork += 1;
      const observer = new MutationObserver(this.handleMutations);
      observer.observe(root, OBSERVER_CONFIG);
      this.observers.set(root, observer);
      this.queueNode(root);
    }

    handleMutations(mutations) {
      if (this.running && this.isCreatorRoute() && !this.creatorLayoutReady) {
        mutations.forEach((mutation) => {
          if (this.mutationTouchesMicroArea(mutation)) {
            this.creatorMutationCounter += 1;
          }
        });
      }
      if (!this.canRun()) return;
      this.cleanSuggestions();
      mutations.forEach((mutation) => {
        if (mutation.type === "childList") {
          mutation.addedNodes.forEach((node) => {
            if (this.isCreatorRoute() && this.creatorLayoutReady && this.isMicroRootCandidate(node)) {
              this.beginCreatorLayoutGate();
            }
            this.queueNode(node);
            if (node.nodeType === Node.ELEMENT_NODE && node.shadowRoot) {
              this.observeRoot(node.shadowRoot);
            }
            if (node.nodeType === Node.ELEMENT_NODE && node.tagName === "IFRAME") {
              this.observeIFrame(node);
            }
            if (node.nodeType === Node.ELEMENT_NODE && node.tagName === "MICRO-APP") {
              this.observeMicroApp(node);
            }
            if (node.nodeType === Node.ELEMENT_NODE && node.tagName === "MICRO-APP-BODY") {
              this.observeRoot(node);
              this.queueNode(node);
            }
          });
        } else if (mutation.type === "characterData" || mutation.type === "attributes") {
          this.queueNode(mutation.target);
        }
      });
    }

    mutationTouchesMicroArea(mutation) {
      if (!mutation) return false;
      const target = mutation.target;
      const targetElement =
        target?.nodeType === Node.ELEMENT_NODE
          ? target
          : target?.nodeType === Node.TEXT_NODE
            ? target.parentElement
            : null;
      if (this.isMicroAreaElement(targetElement)) return true;
      if (mutation.type === "childList") {
        for (const node of mutation.addedNodes || []) {
          if (node.nodeType === Node.ELEMENT_NODE && this.isMicroAreaElement(node)) return true;
          if (node.nodeType === Node.TEXT_NODE && this.isMicroAreaElement(node.parentElement)) return true;
        }
      }
      return false;
    }

    isMicroRootCandidate(node) {
      if (!node || node.nodeType !== Node.ELEMENT_NODE) return false;
      if (node.tagName === "MICRO-APP" || node.tagName === "MICRO-APP-BODY") return true;
      if (node.matches?.(".microapp-container")) return true;
      return false;
    }

    observeMicroApps() {
      document.querySelectorAll("micro-app").forEach((app) => this.observeMicroApp(app));
      document.querySelectorAll("micro-app-body").forEach((body) => {
        this.observeRoot(body);
        this.queueNode(body);
      });
    }

    queueCreatorMicroRoots() {
      document.querySelectorAll("micro-app, micro-app-body, .microapp-container").forEach((root) => {
        this.queueNode(root);
      });
    }

    observeMicroApp(app) {
      if (!app || app.nodeType !== Node.ELEMENT_NODE) return;
      this.observeRoot(app);
      this.queueNode(app);
      if (app.shadowRoot) {
        this.observeRoot(app.shadowRoot);
        this.queueNode(app.shadowRoot);
      }
      const body = app.querySelector("micro-app-body");
      if (body) {
        this.observeRoot(body);
        this.queueNode(body);
      }
      app.querySelectorAll("iframe").forEach((frame) => this.observeIFrame(frame));
    }

    observeIFrame() {
      // Each matched frame runs its own content script. Never scan or overlay a child document twice.
    }

    queueNode(node) {
      if (!node) return;
      this.pendingNodes.add(node);
      this.scheduleFlush();
    }

    scheduleFlush() {
      if (this.flushScheduled) return;
      this.flushScheduled = true;
      setTimeout(() => {
        this.flushScheduled = false;
        this.flush().catch((error) => {
          console.warn("BTE DOM flush failed:", error);
        });
      }, 0);
    }

    _adaptFlushSize(ms) {
      this._flushDurationSamples.push(ms);
      if (this._flushDurationSamples.length > 8) {
        this._flushDurationSamples.shift();
      }
      const avg = this._flushDurationSamples.reduce((a, b) => a + b, 0) / this._flushDurationSamples.length;
      if (avg < 30 && this.maxNodesPerFlush < 400) {
        this.maxNodesPerFlush = Math.min(400, this.maxNodesPerFlush + 30);
      } else if (avg > 100 && this.maxNodesPerFlush > 40) {
        this.maxNodesPerFlush = Math.max(40, this.maxNodesPerFlush - 20);
      }
    }

    async flush() {
      if (!this.canRun()) return;
      if (this.flushInProgress) {
        this.scheduleFlush();
        return;
      }
      this.flushInProgress = true;
      const t0 = Date.now();
      try {
        // A queued ancestor already visits the descendants, except across shadow roots.
        const nodes = Array.from(this.pendingNodes).filter(n => {
          for (let p=n.parentNode; p; p=p.parentNode) if (this.pendingNodes.has(p)) return false;
          return true;
        });
        this.pendingNodes.clear();
        const limit = Math.min(this.maxNodesPerFlush, nodes.length);
        this.walkTraits = new Map();
        for (let i = 0; i < limit; i += 1) {
          this.processNode(nodes[i]);
        }
        for (let i = limit; i < nodes.length; i += 1) {
          this.pendingNodes.add(nodes[i]);
        }
        if (this.spacingParents.size) this.flushSiblingSpacing();
        this.cleanupCounter += 1;
        if (this.cleanupCounter % 20 === 0) {
          this.pruneStateMaps();
        }
      } finally {
        this.walkTraits = null;
        this.flushInProgress = false;
        this._adaptFlushSize(Date.now() - t0);
      }
      this.dispatchTranslations();
      if (this.pendingNodes.size) {
        this.scheduleFlush();
      }
    }

    dispatchTranslations() {
      if (!this.textJobs.length && !this.attrJobs.length) return;
      if (this._activeDispatches >= this._maxConcurrentDispatches) {
        this.dispatchPending = true;
        return;
      }
      this._activeDispatches += 1;
      Promise.resolve()
        .then(() => this.processQueuedTranslations())
        .catch((error) => console.warn("BTE translation dispatch failed:", error))
        .finally(() => {
          this._activeDispatches -= 1;
          if ((this.dispatchPending || this.textJobs.length || this.attrJobs.length) && this.canRun()) {
            this.dispatchPending = false;
            this.dispatchTranslations();
          }
        });
    }

    pruneStateMaps() {
      this.textState.forEach((_state, node) => {
        if (!node || !node.isConnected) {
          this.textState.delete(node);
        }
      });
      this.attrState.forEach((_bucket, element) => {
        if (!element || !element.isConnected) {
          this.attrState.delete(element);
        }
      });
      this.iframeOverlays.forEach((overlay, iframe) => {
        if (!iframe || !iframe.isConnected) {
          if (overlay && overlay.isConnected) {
            overlay.remove();
          }
          this.iframeOverlays.delete(iframe);
        }
      });
      // An observer keeps its root alive: let go of comment threads the page has removed.
      this.observers.forEach((observer, root) => {
        if (root.isConnected) return;
        observer.disconnect();
        this.shadowHover(root,false);
        this.observers.delete(root);
        this.observedRoots.delete(root);
      });
    }

    processNode(node) {
      if (!node) return;
      if (node.nodeType === Node.TEXT_NODE) {
        this.processTextNode(node);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) {
        return;
      }
      if (node.nodeType === Node.ELEMENT_NODE) {
        if (this.shouldSkipElement(node)) return;
        if (node.tagName === "IFRAME") {
          this.observeIFrame(node);
          return;
        }
        this.processAttributes(node);
      }
      const rootDoc = node.ownerDocument || document;
      const walker = rootDoc.createTreeWalker(
        node,
        NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
        {
          acceptNode: (candidate) => {
            if (candidate.nodeType === Node.ELEMENT_NODE) {
              if (this.shouldSkipElement(candidate)) return NodeFilter.FILTER_REJECT;
              return NodeFilter.FILTER_ACCEPT;
            }
            if (candidate.nodeType === Node.TEXT_NODE) {
              if (!candidate.parentElement || this.shouldSkipElement(candidate.parentElement)) {
                return NodeFilter.FILTER_REJECT;
              }
              return NodeFilter.FILTER_ACCEPT;
            }
            return NodeFilter.FILTER_SKIP;
          },
        },
        false
      );
      let current;
      while ((current = walker.nextNode())) {
        if (current.nodeType === Node.TEXT_NODE) {
          this.processTextNode(current);
        } else if (current.nodeType === Node.ELEMENT_NODE) {
          if (current.tagName === "IFRAME") {
            this.observeIFrame(current);
            continue;
          }
          this.processAttributes(current);
          if (current.shadowRoot) {
            this.observeRoot(current.shadowRoot);
          }
        }
      }
    }

    elementTraits(element) {
      const memo = this.walkTraits;
      if (memo?.has(element)) return memo.get(element);
      const parent = element.parentElement || element.getRootNode?.()?.host;
      const base = parent ? this.elementTraits(parent) : { region: policy.fallback() };
      const editable = editableState(element.getAttribute("contenteditable"));
      const traits = {
        owned: base.owned || element.matches("bili-comment-box,bili-comment-rich-textarea,bili-comment-textarea,.reply-box-warp,.reply-box-textarea,.comment-input,.reply-box .placeholder,.reply-box [data-placeholder]") || element.matches(OWNED_SELECTOR) || SKIP_TAGS.has(element.tagName),
        editable: editable === null ? base.editable : editable,
        region: policy.classify(element, base.region)
      };
      memo?.set(element, traits);
      return traits;
    }

    shouldSkipElement(element) {
      if (!element || element.nodeType !== Node.ELEMENT_NODE) return true;
      if (SKIP_TAGS.has(element.tagName)) return true;
      const traits = this.elementTraits(element);
      if (traits.owned || traits.editable || traits.region === "captions") return true;
      if (document.designMode === "on") return true;
      if (this.shouldDelayMicroAreaElement(element)) return true;
      if (this.isStrictCreatorMode() && this.isStrictExcluded(element)) return true;
      return false;
    }

    isMicroAreaElement(element) {
      if (!element || element.nodeType !== Node.ELEMENT_NODE || !element.closest) return false;
      return !!element.closest("micro-app, micro-app-body, .microapp-container");
    }

    shouldDelayMicroAreaElement(element) {
      if (!this.isCreatorRoute() || this.creatorLayoutReady) return false;
      return this.isMicroAreaElement(element);
    }

    isStrictExcluded(element) {
      if (!element || !element.matches) return false;
      return !!element.closest(
        "form, [class*='form'], [class*='editor'], [class*='input'], [class*='upload-input'], .ql-container"
      );
    }

    detectArea(element) {
      return regions.family(this.elementTraits(element).region);
    }

    isTimeLikeText(text) {
      if (!text) return true;
      if (/^\s*[\d.,%]+\s*$/.test(text)) return true;
      return TIME_PATTERNS.some((pattern) => pattern.test(text));
    }

    shouldSkipText(text, parent) {
      const normalized = String(text || "").trim();
      if (!normalized) return true;
      if (ROOT.Slang && parent && ROOT.Slang.line(normalized, this.targetLocale(), this.detectArea(parent))) return false;
      if (this.isTimeLikeText(normalized)) return true;
      if (/^https?:\/\/\S+$/.test(normalized)) return true;
      if (/^[\p{P}\p{S}\s]+$/u.test(normalized)) return true;
      if (!/[㐀-鿿぀-ヿ가-힯]/.test(normalized)) return true;
      if (/^(BV[1-9A-Za-z]{10}|av\d+)$/i.test(normalized)) return true;

      if (this.isStrictCreatorMode()) {
        const tag = parent?.tagName ? parent.tagName.toUpperCase() : "";
        if (!STRICT_ALLOWED_TAGS.has(tag)) return true;
      }
      return false;
    }

    removeBilingualNode(state) {
      if (state.extraNode && state.extraNode.isConnected) {
        state.extraNode.remove();
      }
      state.extraNode = null;
    }

    isStateApplied(node, state, mode) {
      if (!state.applied) return false;
      if (state.bundle) return this.inlineCurrent(state.bundle) && (mode === "off" || !!state.extraNode?.isConnected);
      if (mode === "off") {
        return !!state.injectedValue && node.nodeValue === state.injectedValue;
      }
      return !!state.extraNode && state.extraNode.isConnected && node.nodeValue === state.original;
    }

    isTextModeCurrent(node, state, original, translated, mode) {
      if (!this.isStateApplied(node, state, mode)) return false;
      if (state.bundle) return state.bundle.source === original && state.translation === translated;
      if (state.original.trim() !== original || state.translation !== translated) return false;
      if (mode === "off") {
        return node.nodeValue === translated;
      }
      const expectedExtra = mode === "stacked" ? translated : ` | ${translated}`;
      return state.extraNode?.textContent === expectedExtra;
    }

    applyTextMode(node, state, original, translated, mode) {
      if (this.isTextModeCurrent(node, state, original, translated, mode)) {
        state.inflightSig = "";
        this.textState.set(node, state);
        return;
      }
      if (mode === "off" && state.bundle) {
        this.removeBilingualNode(state);
        this.writeInline(state.bundle,translated);
        state.injectedValue = node.nodeValue;
      } else if (mode === "off") {
        this.removeBilingualNode(state);
        const origVal = state.original || "";
        let leadWs = origVal.match(/^(\s+)/)?.[1] ?? "";
        let trailWs = origVal.match(/(\s+)$/)?.[1] ?? "";
        if (!leadWs && node.previousSibling?.nodeType === Node.ELEMENT_NODE) leadWs = " ";
        if (!trailWs && node.nextSibling?.nodeType === Node.ELEMENT_NODE) trailWs = " ";
        const withWs = leadWs + translated + trailWs;
        if (node.nodeValue !== withWs) {
          node.nodeValue = withWs;
        }
        state.injectedValue = withWs;
        const short=({"Subscribe":"Sub","Subscribed":"Subbed","Subscriptions":"Subs","Watch history":"History","Notifications":"Alerts","My favorites":"Saved"})[translated];
        const parent=node.parentElement;
        if (typeof short==="string" && this.settings.targetLanguage==="en" &&
            ROOT.Regions.groups.interface.includes(state.region) && parent?.childNodes.length===1) {
          const resize=()=>{
            if(!node.isConnected || node.nodeValue!==state.injectedValue || !state.applied) {
              state.widthObserver?.disconnect();return;
            }
            if(!parent.clientWidth)return;
            const ctx=document.createElement("canvas").getContext("2d");
            const css=getComputedStyle(parent);
            ctx.font=css.font;
            const available=parent.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight);
            const value=ctx.measureText(translated).width>available+1 ? leadWs+short+trailWs : withWs;
            if(value!==node.nodeValue) node.nodeValue=state.injectedValue=value;
          };
          state.widthObserver?.disconnect();
          state.widthObserver=new ResizeObserver(resize);
          state.widthObserver.observe(parent);
        }
      } else {
        if (node.nodeValue !== state.original) {
          node.nodeValue = state.original;
        }
        let extraNode = state.extraNode;
        if (!extraNode || !extraNode.isConnected) {
          extraNode = document.createElement("span");
          extraNode.setAttribute("data-bte-owned", "1");
          extraNode.className = `bte-bilingual bte-${mode}`;
          if (state.bundle) {
            state.bundle.root.appendChild(extraNode);
          } else if (node.parentNode) {
            node.parentNode.insertBefore(extraNode, node.nextSibling);
          }
        }
        if (mode === "stacked") {
          if (extraNode.textContent !== translated) {
            extraNode.textContent = translated;
          }
        } else {
          const inlineTranslated = ` | ${translated}`;
          if (extraNode.textContent !== inlineTranslated) {
            extraNode.textContent = inlineTranslated;
          }
        }
        state.extraNode = extraNode;
        state.injectedValue = state.original;
      }
      state.translation = translated;
      state.applied = true;
      state.inflightSig = "";
      this.textState.set(node, state);
    }

    ensureTextState(node) {
      if (!this.textState.has(node)) {
        this.textState.set(node, {
          original: "",
          translation: null,
          extraNode: null,
          injectedValue: "",
          lastSource: "",
          lastLanguage: "",
          lastMode: "",
          requestId: 0,
          inflightSig: "",
          applied: false,
        });
      }
      return this.textState.get(node);
    }

    // Only group inert inline styling inside the same utterance. Preserve every DOM
    // node and refuse links, emoji images, inputs, different regions and mixed widgets.
    collectInline(node) {
      const el = node.parentElement;
      const key = this.elementTraits(el).region;
      if (!inlineRegions.has(key) || !this.modeFor(key)) return null;
      const root = el.closest?.(inlineContainer);
      if (!root || root.childNodes.length > 14 || (root.childNodes.length === 1 && root.firstChild === node)) return null;
      const parts = [];
      const visit = (parent, depth) => {
        if (depth > 4 || parent.childNodes.length > 14) return false;
        for (const child of parent.childNodes) {
          if (child.nodeType === Node.TEXT_NODE) {
            const raw = child.nodeValue;
            if (this.spacingNodes.has(child) || this.textState.get(child)?.applied ||
                this.inlineOwners.has(child) || this.regionFor(parent,raw) !== key) return false;
            if (raw.length) parts.push({node:child,raw,rendered:raw});
          } else if (child.nodeType === Node.ELEMENT_NODE) {
            if (!child.matches("span,em,strong,b,mark,i") || child.matches("[role],[tabindex],[onclick],[aria-hidden],[hidden]") ||
              this.shouldSkipElement(child) || !visit(child,depth+1)) return false;
          }
          if (parts.length > 12) return false;
        }
        return true;
      };
      if (!visit(root,0) || parts.length < 2 || !parts.some(p=>p.node===node)) return null;
      const source = parts.map(p=>p.raw).join("").trim();
      if (source.length > 600 || this.regionFor(root,source) !== key || this.shouldSkipText(source,root)) return null;
      const head = parts[0].node;
      for (const p of parts) {
        this.inlineOwners.set(p.node,head);
        if (p.node !== head) this.textState.delete(p.node);
      }
      const state = this.ensureTextState(head);
      state.original = head.nodeValue;
      state.region = key;
      return state.bundle = {parts,root,source};
    }

    inlineCurrent(bundle) {
      return bundle.root.isConnected && bundle.parts.every(p =>
        p.node.isConnected && bundle.root.contains(p.node) && p.node.nodeValue === p.rendered);
    }

    writeInline(bundle, translated) {
      // Keep stylistic spans in place. Use whole words where possible, never split Unicode clusters.
      const {parts,source} = bundle;
      const output = source ? translated.trim() : "";
      let units = output.match(/\S+\s*/gu) || [];
      if (units.length === 1 && /[㐀-鿿ぁ-ヿก-๛]/u.test(output) && typeof Intl.Segmenter === "function") {
        units = Array.from(new Intl.Segmenter(this.targetLocale(),{granularity:"word"}).segment(output), item=>item.segment);
      }
      let pos = 0, seen = 0;
      const length = parts.reduce((n,p)=>n+p.raw.trim().length,0) || 1;
      for (const part of parts) {
        seen += part.raw.trim().length;
        const end = Math.round(units.length * seen / length);
        const raw = part.raw;
        part.rendered = raw.trim() ? (part===parts[0] ? raw.match(/^\s*/)[0] : "") +
          units.slice(pos,end).join("") + (part===parts.at(-1) ? raw.match(/\s*$/)[0] : "") : raw;
        pos = end;
        if (part.node.nodeValue !== part.rendered) part.node.nodeValue = part.rendered;
      }
    }

    processTextNode(node) {
      if (!this.canRun() || !node?.isConnected || node.nodeType !== Node.TEXT_NODE || !node.parentElement) return;
      const el = node.parentElement;
      if (this.shouldSkipElement(el) || this.spacingNodes.has(node)) return;
      if(this.elementTraits(el).region==="suggestions")return this.previewSuggestion(el);
      const head = this.inlineOwners.get(node);
      let bundle = this.textState.get(head)?.bundle;
      if (bundle && !this.inlineCurrent(bundle)) {
        this.restoreText(head,this.textState.get(head));
        this.textState.delete(head);
        this.queueNode(bundle.root);
        bundle = null;
      }
      bundle ||= this.collectInline(node);
      if (bundle && bundle.parts[0].node !== node) {
        if (head) return;
        return this.processTextNode(bundle.parts[0].node);
      }
      const before = this.textState.get(node);
      const liveValue = node.nodeValue || "";
      const owned = before?.applied && liveValue === before.injectedValue;
      const raw = owned ? before.original : liveValue;
      const source = bundle?.source || raw.trim();
      const key = this.regionFor(el, source);
      const mode = this.modeFor(key);
      if (before && (!owned && before.applied || key !== before.region || raw !== before.original)) {
        this.restoreText(node, before);
        this.textState.delete(node);
      }
      if (!mode || !source || key === "captions") return;
      if(key==="suggestions")return;
      const area = regions.family(key);
      const titleCase = key === "tags";
      const local = this.localTime(key, source);
      if (!local && this.shouldSkipText(source, el)) return;
      const state = this.ensureTextState(node);
      state.region = key;
      state.original = raw;
      const language = this.settings.targetLanguage;

      if (
        state.lastSource === source &&
        state.lastLanguage === language &&
        state.lastMode === mode &&
        this.isStateApplied(node, state, mode)
      ) {
        return;
      }

      {
        const relative = local;
        if (relative) {
          this.notePageWork(area);
          this.applyTextMode(node, state, source, relative, mode);
          state.lastSource = source;
          state.lastLanguage = language;
          state.lastMode = mode;
          this.recordSpacingParent(node);
          return;
        }
      }

      const quick = this.translationManager.peekCached(source, {
        region:key, targetLanguage: language,
        area,
        titleCase,
      });
      if (quick.translation === source) return;
      if (quick.translation) {
        this.notePageWork(area);
        this.applyTextMode(node, state, source, quick.translation, mode);
        state.lastSource = source;
        state.lastLanguage = language;
        state.lastMode = mode;
        this.recordSpacingParent(node);
        return;
      }
      if (quick.fromCache && !quick.translation) {
        this.removeBilingualNode(state);
        if (state.applied && node.isConnected && node.nodeValue !== state.original) {
          node.nodeValue = state.original;
        }
        state.applied = false;
        state.injectedValue = "";
        state.lastSource = source;
        state.lastLanguage = language;
        state.lastMode = mode;
        state.inflightSig = "";
        return;
      }

      // Danmaku only exist while on screen; measuring each one would force a layout per line.
      let target = bundle?.root || el;
      let priority = area === "danmaku" ? this.danmakuPriority(el) : this.getPriorityBucket(target);
      // A synopsis can stay collapsed even while its movie card is visible.
      if (!priority && key === "description") {
        const card = el.closest(".hot-item,.promotion-c,.side-item,.hover-c,.bangumi-item,.bili-video-card");
        if (card) {
          target = card;
          priority = this.getPriorityBucket(card);
        }
      }
      if (priority <= 0 && this.lazyObserver) {
        this.observeLazy(target);
        state.inflightSig = "";
        return;
      }

      const signature = `${language}::${mode}::${source}`;
      if (state.inflightSig === signature) {
        return;
      }
      state.requestId = (state.requestId || 0) + 1;
      state.inflightSig = signature;
      this.notePageWork(area);
      this.textJobs.push({
        node, state, region:key, revision:this.revision,
        area,
        mode,
        source,
        language,
        titleCase,
        priority,
        requestId: state.requestId,
      });
    }

    ensureAttrState(element) {
      if (!this.attrState.has(element)) {
        this.attrState.set(element, {
          original: {},
          requestIds: {},
          regions: {},
          inflight: {},
          applied: {},
          lastSource: {},
          lastLanguage: {},
        });
      }
      return this.attrState.get(element);
    }

    processAttributes(element) {
      if (!element || element.nodeType !== Node.ELEMENT_NODE) return;
      if (!ATTRS.some((attr) => element.hasAttribute(attr))) return;
      if (!this.canRun()) return;
      if (!element.isConnected) return;
      if (this.shouldSkipElement(element)) return;
      const bucket = this.ensureAttrState(element);
      ATTRS.forEach((attr) => {
        if (!element.hasAttribute(attr)) return;
        if (attr === "value" && (isFormControl(element) || this.isStrictCreatorMode())) return;
        const currentValue = element.getAttribute(attr);
        if (!currentValue || !currentValue.trim()) return;
        const isOurs = bucket.applied[attr] && currentValue === bucket.applied[attr];
        const source = isOurs ? bucket.original[attr] : currentValue;
        const key = this.regionFor(element, source, attr);
        bucket.regions[attr] = key;
        const area = regions.family(key);
        const titleCase = key === "tags";
        if (!isOurs && bucket.original[attr] !== source) {
          bucket.original[attr] = source;
          bucket.applied[attr] = bucket.inflight[attr] = "";
          bucket.requestIds[attr] = (bucket.requestIds[attr] || 0) + 1;
        }
        if (!this.modeFor(key) || key === "captions" || key==="suggestions") {
          if (isOurs) element.setAttribute(attr, source);
          bucket.applied[attr] = bucket.inflight[attr] = "";
          return;
        }
        const local = this.localTime(key, source);
        if (!local && this.shouldSkipText(source, element)) return;
        const language = this.settings.targetLanguage;

        if (
          bucket.applied[attr] &&
          currentValue === bucket.applied[attr] &&
          bucket.lastSource[attr] === source &&
          bucket.lastLanguage[attr] === language
        ) {
          bucket.inflight[attr] = "";
          return;
        }

        const quick = local ? {translation:local} : this.translationManager.peekCached(source, {
          region:key, targetLanguage: language,
          area,
          titleCase,
        });
        if (quick.translation) {
          if (currentValue !== quick.translation) {
            this.notePageWork(area);
            element.setAttribute(attr, quick.translation);
          }
          bucket.applied[attr] = quick.translation;
          bucket.lastSource[attr] = source;
          bucket.lastLanguage[attr] = language;
          bucket.inflight[attr] = "";
          return;
        }
        if (quick.fromCache && !quick.translation) {
          bucket.inflight[attr] = "";
          if (bucket.applied[attr]) {
            if (currentValue !== source) {
              element.setAttribute(attr, source);
            }
            bucket.applied[attr] = "";
          }
          bucket.lastSource[attr] = source;
          bucket.lastLanguage[attr] = language;
          return;
        }

        if (this.lazyObserver && this.getPriorityBucket(element) <= 0) {
          this.observeLazy(element);
          return;
        }
        const signature = `${language}::${source}`;
        if (bucket.inflight[attr] === signature) return;
        bucket.requestIds[attr] = (bucket.requestIds[attr] || 0) + 1;
        bucket.inflight[attr] = signature;
        this.notePageWork(area);
        this.attrJobs.push({
          element, region:key, revision:this.revision,
          attr,
          area,
          source,
          language,
          titleCase,
          priority: this.getPriorityBucket(element),
          requestId: bucket.requestIds[attr],
        });
      });
    }

    isLikelyTagElement(element) {
      if (!element) return false;
      const attr = `${element.className || ""} ${element.getAttribute?.("data-type") || ""} ${element.getAttribute?.("role") || ""}`;
      return /(tag|tags|topic|category|chip|label|keyword|badge)/i.test(attr);
    }

    targetLocale() {
      return String((this.settings && this.settings.targetLanguage) || "en");
    }

    relativeLabel(value, unit) {
      const lang = this.targetLocale();
      const n = Number(value);
      if (lang === "en" || typeof Intl === "undefined" || !Intl.RelativeTimeFormat) {
        if (unit === "now") return "just now";
        if (unit === "day" && n === 1) return "yesterday";
        return `${n} ${unit}${n === 1 ? "" : "s"} ago`;
      }
      try {
        if (!this._rtf || this._rtfLang !== lang) {
          this._rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
          this._rtfLang = lang;
        }
        if (unit === "now") return this._rtf.format(0, "second");
        return this._rtf.format(-n, unit);
      } catch (_error) {
        return null;
      }
    }

    dayWithTime(offsetDays, time) {
      const lang = this.targetLocale();
      if (lang === "en" || typeof Intl === "undefined" || !Intl.RelativeTimeFormat) {
        return `${offsetDays === 0 ? "today" : "yesterday"} ${time}`;
      }
      const day = this.relativeLabel(offsetDays === 0 ? 0 : 1, "day");
      return day ? `${day} ${time}` : null;
    }

    localizeRelativeTime(text) {
      const s = String(text || "").trim();
      if (!s || s.length > 12) return null;
      let m;
      if (/^(刚刚|刚才|现在|此刻)$/.test(s)) return this.relativeLabel(0, "now");
      if (/^昨天$/.test(s)) return this.relativeLabel(1, "day");
      if (/^前天$/.test(s)) return this.relativeLabel(2, "day");
      if ((m = s.match(/^(\d+)\s*秒(钟)?前$/))) return this.relativeLabel(m[1], "second");
      if ((m = s.match(/^(\d+)\s*分钟前$/))) return this.relativeLabel(m[1], "minute");
      if ((m = s.match(/^(\d+)\s*(个?小时)前$/))) return this.relativeLabel(m[1], "hour");
      if ((m = s.match(/^(\d+)\s*天前$/))) return this.relativeLabel(m[1], "day");
      if ((m = s.match(/^(\d+)\s*(周|星期|个星期)前$/))) return this.relativeLabel(m[1], "week");
      if ((m = s.match(/^(\d+)\s*个月前$/))) return this.relativeLabel(m[1], "month");
      if ((m = s.match(/^(\d+)\s*年前$/))) return this.relativeLabel(m[1], "year");
      if ((m = s.match(/^今天\s*(\d{1,2}:\d{2})$/))) return this.dayWithTime(0, m[1]);
      if ((m = s.match(/^昨天\s*(\d{1,2}:\d{2})$/))) return this.dayWithTime(1, m[1]);
      return null;
    }

    localTime(key, text) {
      if (!policy.timeKeys.has(key)) return null;
      const s = text.trim().replace(/^[·•・\s]+/, "");
      const prefix = text.trim().slice(0, text.trim().length - s.length);
      const relative = this.localizeRelativeTime(s);
      if (relative) return prefix + relative;
      const lang = this.targetLocale();
      if (key === "duration") {
        const parts = s.match(/^(\d+)\s*(秒|分钟|小时)$/);
        if (parts) return prefix + new Intl.NumberFormat(lang, {style:"unit",
          unit:({"秒":"second","分钟":"minute","小时":"hour"})[parts[2]]}).format(Number(parts[1]));
        return null; // 12:34 already has a universal representation.
      }
      const match = s.match(/^(?:(\d{4})[-/.年])?(\d{1,2})[-/.月](\d{1,2})日?(?:\s+(\d\d?:\d\d(?::\d\d)?))?$/);
      if (match) {
        const [, y, m, d, time] = match;
        const date = new Date(Number(y || 2000), Number(m)-1, Number(d));
        if (date.getMonth() !== Number(m)-1 || date.getDate() !== Number(d)) return null;
        return prefix + date.toLocaleDateString(lang, {year: y ? "numeric" : undefined, month:"short",day:"numeric"}) + (time ? " " + time : "");
      }
      return null;
    }

    danmakuPriority(el) {
      const row=el.closest(policy.listText);
      if(!row)return 2;
      const visible=this.getPriorityBucket(row);
      if(visible)return visible;
      // Pretranslate only the first screen of an already mounted collapsed list.
      const list=row.closest(".bui-danmaku-list,.bpx-player-dm-wrap,.danmaku-list,.bpx-player-dm-list,[class*='danmaku-list-body']");
      if(!list || list.getClientRects().length && row.getClientRects().length)return 0;
      if(!this.previewRows){
        this.previewRows=new WeakMap();
        queueMicrotask(()=>{this.previewRows=null;});
      }
      if(!this.previewRows.has(list)){
        const rows=list.querySelectorAll(policy.listText),first=new Set();
        for(let i=0;i<Math.min(rows.length,24);i++)first.add(rows[i]);
        this.previewRows.set(list,first);
      }
      return this.previewRows.get(list).has(row)?1:0;
    }

    getPriorityBucket(element) {
      const el = element?.nodeType === Node.ELEMENT_NODE ? element : element?.parentElement;
      if (!el || !el.getBoundingClientRect) return 0;
      if (this.isCreatorRoute() && this.matchesCreatorPriority(el)) return 3;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || document.documentElement.clientHeight || 0;
      const vw = window.innerWidth || document.documentElement.clientWidth || 0;
      if (vh <= 0 || vw <= 0) return 0;
      if (rect.width === 0 && rect.height === 0) return 0;
      const isVisible = rect.bottom >= 0 && rect.top <= vh && rect.right >= 0 && rect.left <= vw;
      if (isVisible) return 2;
      const aheadPx = vh * (this._aheadViewports || 1);
      const near = rect.bottom >= -vh && rect.top <= vh + aheadPx;
      return near ? 1 : 0;
    }

    matchesCreatorPriority(element) {
      if (!element || !element.matches) return false;
      return CREATOR_PRIORITY_SELECTORS.some((selector) => {
        try {
          return !!(element.matches(selector) || element.closest(selector));
        } catch (_error) {
          return false;
        }
      });
    }

    groupJobsByAreaLanguage(jobs) {
      const grouped = new Map();
      jobs.forEach((job) => {
        const key = `${job.region}::${job.area}::${job.language}::${job.priority}::${job.titleCase ? 1 : 0}`;
        if (!grouped.has(key)) {
          grouped.set(key, {
            area: job.area, region: job.region,
            language: job.language,
            priority: job.priority || 0,
            titleCase: !!job.titleCase,
            jobs: [],
          });
        }
        grouped.get(key).jobs.push(job);
      });
      return Array.from(grouped.values()).sort((a, b) => {
        const priorityCmp = (b.priority || 0) - (a.priority || 0);
        if (priorityCmp !== 0) return priorityCmp;
        const ia = AREA_PRIORITY.indexOf(a.area);
        const ib = AREA_PRIORITY.indexOf(b.area);
        return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
      });
    }

    withTraits(work) {
      const prev = this.walkTraits;
      this.walkTraits = new Map();
      try { return work(); } finally { this.walkTraits = prev; }
    }

    currentJob(job) {
      if (!this.canRun() || job.revision !== this.revision) return false;
      const el = job.element || job.node?.parentElement;
      if (!el?.isConnected || !this.modeFor(job.region) || this.shouldSkipElement(el)) return false;
      if (this.regionFor(el, job.source, job.attr) !== job.region) return false;
      if (job.node) {
        const state = this.textState.get(job.node);
        if (state !== job.state || state?.requestId !== job.requestId) return false;
        return state.bundle ? this.inlineCurrent(state.bundle) :
          job.node.nodeValue === (state.applied ? state.injectedValue : state.original);
      }
      const bucket = this.attrState.get(el);
      const live = el.getAttribute(job.attr);
      return bucket?.requestIds[job.attr] === job.requestId && (live === job.source || live === bucket.applied[job.attr]);
    }

    async translateGroupedJobs(group, options, onPartial) {
      const uniqueTexts = [];
      const seen = new Set();
      this.withTraits(() => group.jobs.forEach((job) => {
        if (seen.has(job.source) || !this.currentJob(job)) return;
        seen.add(job.source);
        uniqueTexts.push(job.source);
      }));
      if (!uniqueTexts.length) return new Map();
      const translated = await this.translationManager.translateMany(uniqueTexts, {
        ...options,
        priority: group.priority >= 2 ? 20 : 10,
        region: group.region, scope:group.jobs[0].revision,
        valid: () => this.canRun() && group.jobs[0].revision === this.revision,
        onPartial,
      });
      const bySource = new Map();
      uniqueTexts.forEach((source, index) => {
        const translation = translated[index]?.translation || null;
        bySource.set(source, translation);
      });
      return bySource;
    }

    applyTextResult(job, translated, final) {
      if (!this.currentJob(job)) return;
      const state = this.textState.get(job.node);
      if (!state || state.requestId !== job.requestId) return;
      state.inflightSig = "";
      // Players reuse elements (danmaku especially); never put an old line's translation on new text.
      const live = job.node.nodeValue || "";
      const showsSource = state.bundle?.source === job.source || live.trim() === job.source ||
        (!!state.injectedValue && live === state.injectedValue && (state.original || "").trim() === job.source);
      if (!showsSource) return;
      if (translated) {
        this.applyTextMode(job.node, state, job.source, translated, job.mode);
        state.lastSource = job.source;
        state.lastLanguage = job.language;
        state.lastMode = job.mode;
        this.recordSpacingParent(job.node);
      } else if (final) {
        this.removeBilingualNode(state);
        if (state.applied && job.node.isConnected && job.node.nodeValue !== state.original) {
          job.node.nodeValue = state.original;
        }
        state.applied = false;
        state.injectedValue = "";
      }
    }

    applyAttrResult(job, translated, final) {
      if (!this.currentJob(job)) return;
      const bucket = this.attrState.get(job.element);
      if (!bucket || bucket.requestIds[job.attr] !== job.requestId) return;
      bucket.inflight[job.attr] = "";
      if (!job.element.isConnected) return;
      if (!translated) {
        if (final) {
          bucket.lastSource[job.attr] = job.source;
          bucket.lastLanguage[job.attr] = job.language;
        }
        return;
      }
      if (job.element.getAttribute(job.attr) !== translated) {
        job.element.setAttribute(job.attr, translated);
      }
      bucket.applied[job.attr] = translated;
      bucket.lastSource[job.attr] = job.source;
      bucket.lastLanguage[job.attr] = job.language;
    }

    // Attribute text rides along with visible text only while it fits in the same request; the
    // rest goes after all visible and nearby text.
    splitAttributeOverflow(groups) {
      const limit = typeof this.translationManager.batchItemLimit === "function" ? this.translationManager.batchItemLimit() : 25;
      const out = [];
      groups.forEach((group) => {
        const textSources = new Set(group.jobs.filter((job) => job.node).map((job) => job.source));
        const attrOnly = group.jobs.filter((job) => !job.node && !textSources.has(job.source));
        const attrSources = new Set(attrOnly.map((job) => job.source));
        if (!attrOnly.length || !textSources.size || textSources.size + attrSources.size <= limit) {
          out.push(group);
          return;
        }
        const moved = new Set(attrOnly);
        out.push({ ...group, jobs: group.jobs.filter((job) => !moved.has(job)) });
        out.push({ ...group, priority: (group.priority || 0) - 1.5, jobs: attrOnly, deferred: true });
      });
      return out;
    }

    async processQueuedTranslations() {
      if (!this.textJobs.length && !this.attrJobs.length) {
        return;
      }
      const jobs = this.textJobs.splice(0, this.textJobs.length).concat(this.attrJobs.splice(0, this.attrJobs.length));
      const danmaku = jobs.filter(job=>job.area==="danmaku" && !(job.node?.parentElement||job.element)?.closest(policy.listText));
      if (danmaku.length) this.queueDanmakuJobs(danmaku);
      await this.runJobs(danmaku.length ? jobs.filter(job=>!danmaku.includes(job)) : jobs);
    }

    async runJobs(jobs) {
      if (!jobs.length) return;
      const apply = (job, translated, final) =>
        job.node ? this.applyTextResult(job, translated, final) : this.applyAttrResult(job, translated, final);

      const groups = this.splitAttributeOverflow(this.groupJobsByAreaLanguage(jobs));
      const runGroup = async (group) => {
        if (!this.canRun()) return;
        const jobsBySource = new Map();
        group.jobs.forEach((job) => {
          if (!jobsBySource.has(job.source)) jobsBySource.set(job.source, []);
          jobsBySource.get(job.source).push(job);
        });
        const painted = new Set();
        const map = await this.translateGroupedJobs(group, {
          targetLanguage: group.language,
          area: group.area,
          titleCase: group.titleCase,
        }, ({ source, translation }) => {
          if (!translation) return;
          this.withTraits(() => (jobsBySource.get(source) || []).forEach((job) => apply(job, translation, false)));
          painted.add(source);
        });
        if (!this.canRun()) return;
        this.withTraits(() => group.jobs.forEach((job) => {
          if (!painted.has(job.source)) apply(job, map.get(job.source) || null, true);
        }));
      };
      try {
        await Promise.all(groups.filter((group) => !group.deferred).map(runGroup));
        await Promise.all(groups.filter((group) => group.deferred).map(runGroup));
        if (!this.canRun()) return;
        this.flushSiblingSpacing();
      } finally {
        jobs.forEach((job) => this.releaseJob(job));
      }
    }

    releaseJob(job) {
      if (job.revision !== this.revision) return;
      if (job.node) {
        const state = this.textState.get(job.node);
        if (state && state === job.state && state.requestId === job.requestId && state.inflightSig) {
          state.inflightSig = "";
        }
        return;
      }
      const bucket = this.attrState.get(job.element);
      if (bucket && bucket.requestIds[job.attr] === job.requestId && bucket.inflight[job.attr]) {
        bucket.inflight[job.attr] = "";
      }
    }

    queueDanmakuJobs(jobs) {
      const now = Date.now();
      jobs.forEach((job) => {
        job.queuedAt = now;
        this.danmakuJobs.push(job);
      });
      this.pumpDanmaku();
    }

    pumpDanmaku() {
      if (this.danmakuBusy || this.danmakuTimer || !this.danmakuJobs.length) return;
      const wait = this.danmakuSentAt + DANMAKU_MIN_GAP_MS - Date.now();
      if (wait > 0) {
        this.danmakuTimer = setTimeout(() => {
          this.danmakuTimer = null;
          this.pumpDanmaku();
        }, wait);
        return;
      }
      const now = Date.now();
      const queued = this.danmakuJobs.splice(0, this.danmakuJobs.length);
      const live = queued.filter((job) =>
        now - job.queuedAt <= DANMAKU_MAX_WAIT_MS && (job.node || job.element).isConnected
      );
      const batch = live.slice(-DANMAKU_MAX_BATCH);
      const sent = new Set(batch);
      queued.forEach((job) => {
        if (!sent.has(job)) this.releaseJob(job);
      });
      if (!batch.length || !this.canRun()) {
        batch.forEach((job) => this.releaseJob(job));
        return;
      }
      this.danmakuSentAt = now;
      this.danmakuBusy = true;
      this.runJobs(batch)
        .catch((error) => console.warn("BTE danmaku translation failed:", error))
        .finally(() => {
          this.danmakuBusy = false;
          this.pumpDanmaku();
        });
    }

    isInlineJoinChar(char) {
      return /[A-Za-z0-9+#]/.test(char || "");
    }

    isMentionNode(node) {
      if (!node || node.nodeType !== Node.ELEMENT_NODE) return false;
      const text = (node.textContent || "").trim();
      if (!text) return false;
      if (text.startsWith("@") || text.startsWith("#")) return true;
      const cls = `${node.className || ""}`;
      return /jump-link|user-name|at-user|reply-at|topic|account/i.test(cls);
    }

    getHeadChar(node) {
      if (!node) return "";
      if (node.nodeType === Node.TEXT_NODE) {
        const value = (node.nodeValue || "").trimStart();
        return value.charAt(0);
      }
      if (node.nodeType === Node.ELEMENT_NODE) {
        const value = (node.textContent || "").trimStart();
        return value.charAt(0);
      }
      return "";
    }

    getTailChar(node) {
      if (!node) return "";
      if (node.nodeType === Node.TEXT_NODE) {
        const value = (node.nodeValue || "").trimEnd();
        return value.charAt(value.length - 1);
      }
      if (node.nodeType === Node.ELEMENT_NODE) {
        const value = (node.textContent || "").trimEnd();
        return value.charAt(value.length - 1);
      }
      return "";
    }

    // Text at the edge of a node that we replaced with a translation.
    translatedEdge(node, fromEnd) {
      let text = node;
      if (node && node.nodeType === Node.ELEMENT_NODE) {
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, {
          acceptNode: (n) => ((n.nodeValue || "").trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP),
        });
        text = fromEnd ? walker.lastChild() : walker.firstChild();
      }
      if (!text || text.nodeType !== Node.TEXT_NODE) return false;
      const state = this.textState.get(text);
      return !!(state && state.applied && (text.nodeValue || "").trim() !== (state.original || "").trim());
    }

    needsSiblingSpace(leftNode, rightNode) {
      // Only around our own text: never add spaces inside words the page split into pieces.
      if (!this.translatedEdge(leftNode, true) && !this.translatedEdge(rightNode, false)) return false;
      const tail = this.getTailChar(leftNode);
      const head = this.getHeadChar(rightNode);
      if (!tail || !head) return false;
      if (/\s/.test(tail) || /\s/.test(head)) return false;
      if (this.isMentionNode(leftNode) || this.isMentionNode(rightNode)) {
        if (/[)\]}>,.!?;:\u3001\uff0c\u3002\uff01\uff1f\uff1b\uff1a]/.test(head)) return false;
        if (/[([{<\uff08]/.test(tail)) return false;
        return true;
      }
      if (!this.isInlineJoinChar(tail) && !this.isInlineJoinChar(head)) return false;
      if (/[\u4e00-\u9fff]/.test(tail) && /[\u4e00-\u9fff]/.test(head)) return false;
      return true;
    }

    recordSpacingParent(node) {
      if (this.inlineOwners.has(node)) return;
      let el = node && node.parentElement;
      let depth = 0;
      while (el && depth < 4) {
        this.spacingParents.add(el);
        if (!INLINE_WRAP_TAGS.has(el.tagName)) break;
        el = el.parentElement;
        depth += 1;
      }
    }

    injectSpaceBetween(leftNode, rightNode) {
      if (!leftNode || !rightNode || !rightNode.parentNode) return;
      const spacer = document.createTextNode(" ");
      rightNode.parentNode.insertBefore(spacer, rightNode);
      this.spacingNodes.add(spacer);
    }

    enforceSiblingSpacing(parent) {
      if (!parent || !parent.isConnected || !parent.childNodes || parent.childNodes.length < 2) return;
      const nodes = Array.from(parent.childNodes);
      for (let i = 0; i < nodes.length - 1; i += 1) {
        const leftNode = nodes[i];
        const rightNode = nodes[i + 1];
        if (!leftNode || !rightNode) continue;
        if (this.spacingNodes.has(leftNode) || this.spacingNodes.has(rightNode)) continue;
        if (this.needsSiblingSpace(leftNode, rightNode)) {
          this.injectSpaceBetween(leftNode, rightNode);
        }
      }
    }

    flushSiblingSpacing() {
      this.spacingNodes.forEach((node) => {
        if (!node || !node.isConnected) {
          this.spacingNodes.delete(node);
        }
      });
      if (this.isCreatorRoute()) {
        this.spacingParents.clear();
        return;
      }
      this.spacingParents.forEach((parent) => {
        this.enforceSiblingSpacing(parent);
      });
      this.spacingParents.clear();
    }

    injectStyles() {
      if (this.stylesInjected) return;
      this.stylesInjected = true;
      const style = document.createElement("style");
      style.setAttribute("data-bte-owned", "1");
      style.textContent = `
        .bte-bilingual[data-bte-owned="1"], .bte-bilingual {
          opacity: 0.88;
          color: inherit;
        }
        .bte-stacked {
          display: block;
          font-size: 0.92em;
          line-height: 1.25;
          margin-top: 0.1em;
        }
        .bte-sideBySide {
          display: inline;
          font-size: 0.95em;
        }
        .bte-preview {position:fixed;pointer-events:none;z-index:2147483645;max-width:min(360px,90vw);border-radius:6px;background:#212327;color:white;padding:5px 9px;font:14px/1.4 system-ui;overflow-wrap:anywhere}
        .bte-selection[data-bte-owned] {
          position: fixed; z-index: 2147483647; max-width: min(400px, 90vw); max-height: 40vh;
          overflow: auto; padding: 9px 13px; color: #f5f7fc; background: #212327; border-radius: 10px;
          font: 15px/1.55 system-ui, sans-serif; white-space: pre-wrap; overflow-wrap: anywhere;
          text-align: left; box-shadow: 0 4px 18px #0003;
        }
        .bte-selection[data-bte-owned] button {
          all: unset; cursor: pointer; color: #ff96b5; font-weight: 600; display: block;
        }
        .bte-selection[data-bte-owned] button:focus-visible { outline: 2px solid currentColor; }
        .bte-hover-tip {
          position: fixed; z-index: 2147483646; max-width: 320px; padding: 5px 9px;
          background: #23262e; color: #e6e9ef; border-radius: 6px; font: 13px/1.45 system-ui, sans-serif;
          box-shadow: 0 3px 10px rgba(0,0,0,.3); pointer-events: none; white-space: pre-wrap;
        }
      `;
      (document.head || document.documentElement).appendChild(style);
    }
  }

  ROOT.DomTranslator = DomTranslator;
})();
