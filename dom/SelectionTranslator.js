(function () {
  const ROOT = window.BTE;
  const labels = {
    zh: ["划词翻译","翻译","暂无译文"],
    en: ["Translate selected text","Translate","No translation available"],
    fr: ["Traduire la sélection","Traduire","Traduction indisponible"],
    ja: ["選択範囲を翻訳","翻訳","翻訳できません"],
    ru: ["Перевод выделенного текста","Перевести","Нет перевода"],
    vi: ["Dịch văn bản đã chọn","Dịch","Không có bản dịch"],
    id: ["Terjemahkan teks pilihan","Terjemahkan","Terjemahan tidak tersedia"],
    ko: ["선택한 텍스트 번역","번역","번역할 수 없습니다"],
    th: ["แปลข้อความที่เลือก","แปล","ไม่มีคำแปล"],
    pt: ["Traduzir seleção","Traduzir","Tradução indisponível"],
    es: ["Traducir selección","Traducir","Traducción no disponible"]
  };
  class SelectionTranslator {
    constructor(dom) {
      this.dom = dom;
      this.close = () => { this.card?.remove(); this.card = null; };
      this.outside = e => { if (!this.card?.contains(e.target)) this.close(); };
      this.end = e => {
        if (e.button !== 0 || this.card?.contains(e.target)) return;
        const selection = this.read(e);
        if (selection) this.show(selection);
      };
      this.key = e => {
        if (e.key === "Escape") this.close();
        if (!e.isTrusted || e.repeat || !e.altKey || !e.shiftKey || e.metaKey || e.ctrlKey || e.code !== "KeyT") return;
        const selection = this.read(e);
        if (selection) {
          e.preventDefault();
          this.show(selection,true);
        }
      };
    }
    static label(lang) { return (labels[lang] || labels.en)[0]; }
    bind(active) {
      this.close();
      if (!!this.active === !!active) return;
      this.active = active;
      const method = active ? "addEventListener" : "removeEventListener";
      document[method]("pointerdown",this.outside,true);
      document[method]("pointerup",this.end,true);
      document[method]("keydown",this.key,true);
      document[method]("scroll",this.outside,true);
    }
    read(event) {
      if (!this.active || !this.dom.canRun()) return null;
      const el = event.composedPath?.()[0] || event.target;
      const exclude = 'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[data-bte-owned]';
      if (el?.closest?.(exclude)) return null;
      const root=el?.getRootNode?.();
      const sel=root?.getSelection?.() || window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount!==1) return null;
      const range=sel.getRangeAt(0);
      const text=sel.toString().trim();
      if (!text || text.length>1500 || range.cloneContents().querySelector(exclude+",[data-extension-id]") || !/[\p{L}\p{N}]/u.test(text)) return null;
      for (const n of [sel.anchorNode,sel.focusNode]) {
        const parent = n?.nodeType===1 ? n : n?.parentElement;
        if (!parent || parent.closest(exclude)) return null;
        const traits=this.dom.elementTraits(parent);
        if (traits.owned || traits.editable) return null;
      }
      return {text,rect:range.getBoundingClientRect(),sel};
    }
    show({text,rect,sel},immediate=false) {
      this.close();
      this.dom.hideHoverTip();
      const cfg=this.dom.settings;
      const useZh=cfg.regionLanguage === "zh" || (!cfg.regionLanguage && /^zh/i.test(navigator.language));
      const [,translate,unavailable]=labels[useZh?"zh":cfg.targetLanguage] || labels.en;
      const card=this.card=document.createElement("div");
      card.dataset.bteOwned="1";
      card.className="bte-selection";
      card.setAttribute("role","status");
      const content=document.createElement("span");
      content.className="bte-result";
      const close=document.createElement("button");
      close.type="button";close.textContent="×";close.setAttribute("aria-label",useZh?"关闭":"Close");
      close.onclick=this.close;
      const position=()=>{
        if(!card.isConnected)return;
        card.style.left=Math.max(6,Math.min(rect.left,window.innerWidth-card.offsetWidth-6))+"px";
        card.style.top=Math.max(6,rect.bottom+card.offsetHeight+12<window.innerHeight ?
          rect.bottom+6 : rect.top-card.offsetHeight-6)+"px";
        for(const menu of document.querySelectorAll(".bili-header [role=menu],.bili-header .v-popover-content,.bili-popover__popper,.bili-header .search-panel,.bili-header__channel-panel,nav .popover")) {
          const m=menu.getBoundingClientRect(), c=card.getBoundingClientRect();
          if(!m.width||!m.height||getComputedStyle(menu).visibility==="hidden"||m.bottom<c.top||m.top>c.bottom||m.left>c.right||m.right<c.left)continue;
          if(m.bottom+c.height+10<innerHeight)card.style.top=m.bottom+6+"px";
          else if(m.left>c.width+10)card.style.left=m.left-c.width-6+"px";
          else if(m.right+c.width+10<innerWidth)card.style.left=m.right+6+"px";
          else if(m.top>c.height+10)card.style.top=m.top-c.height-6+"px";
        }
      };
      const valid=()=>this.dom.canRun() && this.active && this.card===card && card.isConnected;
      const run=async()=>{
        if (!valid() || sel.toString().trim()!==text) { this.close(); return; }
        card.replaceChildren(content,close);content.textContent="…";position();
        try {
          const [reply]=await this.dom.translationManager.translateMany([text],{
            area:"selection", region:"selection", targetLanguage:cfg.targetLanguage, valid,
            skipDictionary:true, skipKnownTranslated:false, priority:55, scope:++this.dom.hoverTicket,
          });
          if (valid()) content.textContent=reply?.translation || unavailable;
        } catch (_) {
          if (valid()) content.textContent=unavailable;
        }
        if (valid()) position();
      };
      (document.fullscreenElement || document.body).appendChild(card);
      setTimeout(position,350);
      if (immediate) return run();
      const button=document.createElement("button");
      button.type="button";
      button.textContent=translate;
      button.title="Alt + Shift + T";
      button.addEventListener("mousedown",e=>e.preventDefault());
      button.onclick=e=>{ if(e.isTrusted) run(); };
      card.appendChild(button);position();
    }
  }
  ROOT.SelectionTranslator=SelectionTranslator;
})();
