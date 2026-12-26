(function () {
  const R = window.BTE.Regions;
  const byId = id => document.getElementById(id);

  // UI and TXT use the same syntax. Existing storage keeps its unambiguous separator.
  function parseLine(raw) {
    const line=raw.trim();
    if(!line)return null;
    const match=line.match(/^(?:"((?:[^"\\]|\\.)+)"|([^\s=]+))(?:(?:\s*=\s*|\s+)(.*))?$/u);
    if(!match)return null;
    const key=match[1]?.replace(/\\(["\\])/g,"$1") || match[2];
    const value=match[3]?.trim();
    if(!key.trim() || key.includes("=") || (match[3]!==undefined && !value))return null;
    return [key,value||key];
  }
  function displayTerms(text) {
    return text.split("\n").map(line=>{
      const i=line.indexOf("=");
      const key=(i<0?line:line.slice(0,i)).trim();
      const value=i<0?"":line.slice(i+1).trim();
      const term=/\s|"/.test(key)?JSON.stringify(key):key;
      return !value||value===key ? term : term+(value.startsWith("=")?" = ":" ")+value;
    }).join("\n");
  }
  R.termFormat={parseLine,displayTerms};

  R.mount = function (save) {
    const box = byId("regionList");
    const preset = byId("regionPreset");
    const selection = byId("selectionToggle");
    selection.onchange = () => save({selectionEnabled:selection.checked});
    const terms = byId("regionTerms");
    const langButton = byId("regionLanguage");
    const controls = new Map();
    let ui, current, dirty = false, editing;
    const make = (tag, parent, label) => {
      const el = document.createElement(tag);
      if (label) el.textContent = label;
      parent.appendChild(el);
      return el;
    };
    const populate = (select, keys, copy) => {
      select.replaceChildren();
      for (const key of keys) make("option",select, copy[key]).value = key;
    };
    function build(lang) {
      const copy = R.labels[lang] || R.labels.en;
      const open = new Set([...box.querySelectorAll("details[open]")].map(d => d.dataset.group));
      ui = lang;
      langButton.textContent = ui === "zh" ? current.targetLanguage.toUpperCase() : "简中";
      document.querySelectorAll('#panelExclude [data-i18n="translateAreas"]').forEach(el => el.textContent = copy.title);
      byId("regionOff").textContent = copy.disabled;
      byId("regionTermsLabel").textContent = copy.dictionary;
      byId("regionHelp").textContent = copy.help;
      byId("regionSave").textContent = copy.save;
      populate(preset, [...R.presets, "custom"], copy);
      preset.options[preset.options.length-1].disabled = true;
      preset.setAttribute("aria-label",copy.title);
      controls.clear();
      box.replaceChildren();
      for (const [group, keys] of Object.entries(R.groups)) {
        const card = make("details", box);
        card.className = "card";
        card.dataset.group = group;
        card.open = open.has(group);
        const summary = make("summary",card,copy["group_"+group]);
        make("span",summary).id = "count-" + group;
        for (const key of keys) {
          const row = make("div",card);
          row.className = "row";
          make("span",row,copy[key]).className = "row-label";
          const select = make("select",row);
          select.id = "region-" + key;
          select.setAttribute("aria-label",copy[key]);
          populate(select,R.allowed(key), copy);
          select.addEventListener("change", () => {
            if(key==="inputPreview" && !approve(select.value)) {select.value="original";return;}
            save({regions:{[key]:select.value}});
          });
          controls.set(key,select);
        }
      }
    }
    const approve=value=>value==="original" || current.regions.inputPreview!=="original" ||
      confirm(ui==="zh"?"开启后，搜索框、评论和弹幕中的输入可能发送给外部翻译服务。仅预览，不会提交。继续？":"Typed searches, comments and danmaku may be sent to external translation services for preview. Continue?");
    preset.addEventListener("change", () => {
      const plan=current.plans.find(p=>p.id===preset.value);
      const regions=plan?.regions || R.preset(preset.value);
      if(!approve(regions.inputPreview||"original")) {preset.value="custom";return;}
      save({regions,planId:plan?.id||""});
    });
    langButton.addEventListener("click", () => save({regionLanguage:ui === "zh" ? "target" : "zh"}));
    const drafts=new Map();
    terms.addEventListener("input", () => {dirty=true;drafts.set(editing,terms.value);});
    byId("regionSave").addEventListener("click", async () => {
      const text = terms.value.trim();
      const key=editing, lines=[];
      for(const [i,line] of terms.value.split("\n").entries()){
        if(!line.trim())continue;
        const pair=parseLine(line);
        if(!pair)return alert((ui==="zh"?"格式错误，行号 ":"Invalid line ")+(i+1));
        lines.push(pair.join(" = "));
      }
      const stored=lines.join("\n");
      if (await save({glossary:{[key]:stored}}) && drafts.get(key)?.trim()===text) {
        drafts.delete(key);
        if(key===editing){dirty=false;terms.value=displayTerms(stored);}
      }
    });
    function renderTools(s) {
      const t=(cn,en)=>ui==="zh"?cn:en;
      const plans=byId("plans"), packs=byId("packs");
      plans.replaceChildren(); packs.replaceChildren();
      function button(parent,label,fn) {
        const b=make("button",parent,label); b.type="button"; b.onclick=fn;
      }
      const selected=preset.value;
      preset.querySelector("optgroup")?.remove();
      const group=make("optgroup",preset);
      group.label=t("我的方案","My presets");
      const active=s.plans.find(p=>p.id===s.planId);
      const changed=active && R.keys.some(k=>active.regions[k]!==s.regions[k]);
      for (const plan of s.plans) {
        make("option",group,plan.name+(plan===active && changed?t(" · 已修改"," · Edited"):"")).value=plan.id;
      }
      preset.value=active?.id||selected;
      function storePlan(old) {
        const name=prompt(t("方案名称","Preset name"),old?.name||"")?.trim();
        if (!name) return;
        if(s.plans.some(p=>p!==old && p.name===name))return alert(t("该名称已存在","Name already used"));
        const plan={id:old?.id||crypto.randomUUID(),name,regions:old?.regions||s.regions};
        save({plans:old?s.plans.map(p=>p===old?plan:p):[...s.plans,plan],planId:plan.id});
      }
      button(plans,active?t("另存为","Save as"):t("保存当前自定义为预设","Save custom settings as preset"),()=>storePlan());
      if(active){
        if(changed)button(plans,t("更新","Update"),()=>save({plans:s.plans.map(p=>p===active?{...p,regions:s.regions}:p)}));
        button(plans,t("重命名","Rename"),()=>storePlan(active));
        button(plans,t("删除","Delete"),()=>confirm(active.name+"?")&&save({plans:s.plans.filter(p=>p!==active),planId:""}));
      }
      const lang=s.targetLanguage;
      terms.placeholder="直播 "+({en:"Live",ja:"ライブ",ru:"Эфир",fr:"En direct",ko:"라이브",th:"สด",vi:"Trực tiếp",id:"Siaran langsung",pt:"Ao vivo",es:"En directo"}[lang]||lang)+"\n哔哩哔哩";
      const all=s.packs;
      const onLanguage=all.filter(p=>p.lang===lang);
      make("div",packs,t("仅用于内容 · 手写词条优先 · 上方词典优先","Content only · Personal entries first, then packs in order"));
      button(packs,t("导入 TXT","Import TXT"),()=>{
        const file=make("input",packs);file.type="file";file.accept=".txt";file.hidden=true;
        file.onchange=async()=>{
          const f=file.files[0];if(!f)return;
          if(f.size>262144)return alert("Max 256 KB");
          const seen=new Map(), conflicts=[], invalid=[];
          const current=new Map();
          for(const text of [s.glossary[lang],...onLanguage.filter(p=>p.enabled).map(p=>p.text)]){
            for(const line of (text||"").split("\n")) {
              const [key,...rest]=line.split("=");
              if(!current.has(key.trim()))current.set(key.trim(),rest.join("=").trim()||key.trim());
            }
          }
          (await f.text()).split(/\r?\n/).forEach((line,i)=>{
            if(!line.trim())return;
            const match=parseLine(line);
            if(!match){invalid.push(i+1);return;}
            const [k,v]=match,prev=seen.get(k)||current.get(k);
            if(prev && prev!==v)conflicts.push(k+" · "+prev+" → "+v);
            if(!seen.has(k))seen.set(k,v);
          });
          if(!seen.size || invalid.length)return alert(t("格式错误，检查行号 ","Invalid lines ")+invalid.slice(0,20).join(", "));
          const preview=[f.name+" · "+lang+" · "+seen.size,...Array.from(seen).slice(0,3).map(a=>a.join(" → ")),
            t("冲突 ","Conflicts ")+conflicts.length,...conflicts.slice(0,8),t("默认保留原译，固定按钮不受影响。","Existing entries win. Fixed controls are protected.")].join("\n");
          if(!confirm(preview))return;
          const first=conflicts.length && confirm(t("将新包排在其他包之前？手写词条仍优先。","Prioritize this pack? Personal entries still win."));
          const pack={lang,name:f.name,enabled:true,text:Array.from(seen).map(a=>a.join(" = ")).join("\n")};
          save({packs:first?[pack,...all]:[...all,pack]});
        };
        file.click();
      });
      for(const pack of onLanguage){
        const row=make("div",packs,pack.name+" ");
        button(row,pack.enabled?t("停用","Disable"):t("启用","Enable"),()=>save({packs:all.map(p=>p===pack?{...p,enabled:!p.enabled}:p)}));
        const rest=all.filter(p=>p!==pack);
        button(row,"↑",()=>save({packs:[pack,...rest]}));
        button(row,t("导出","Export"),()=>{
          const a=document.createElement("a");a.download=pack.name;
          a.href=URL.createObjectURL(new Blob([displayTerms(pack.text)],{type:"text/plain"}));
          a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
        });
        button(row,t("删除","Delete"),()=>confirm(pack.name+"?")&&save({packs:rest}));
      }
    }
    return (settings) => {
      current = settings;
      const zh = settings.regionLanguage === "zh" || (!settings.regionLanguage && /^zh/i.test(navigator.language));
      const lang = zh ? "zh" : settings.targetLanguage;
      if (lang !== ui) build(lang);
      selection.checked = !!settings.selectionEnabled;
      byId("selectionLabel").textContent = window.BTE.SelectionTranslator.label(lang);
      langButton.textContent = ui === "zh" ? settings.targetLanguage.toUpperCase() : "简中";
      document.querySelectorAll('#panelExclude [data-i18n="translateAreas"]').forEach(el => el.textContent = (R.labels[lang] || R.labels.en).title);
      byId("regionOff").hidden = settings.enabled;
      if (!dirty || editing !== settings.targetLanguage) {
        editing = settings.targetLanguage;
        terms.value = drafts.get(editing) ?? displayTerms(settings.glossary?.[editing] || "");
        dirty = drafts.has(editing);
      }
      preset.value = R.presets.find(name => {
        const p=R.preset(name);
        return R.keys.every(k => p[k] === settings.regions[k]);
      }) || "custom";
      renderTools(settings);
      controls.forEach((select,key) => {
        select.value = settings.regions[key];
        select.classList.toggle("active", select.value !== "original");
      });
      for (const [group,keys] of Object.entries(R.groups)) {
        byId("count-"+group).textContent = keys.filter(key => settings.regions[key] !== "original").length+" / "+keys.length;
      }
    };
  };
})();
