const assert=require("node:assert/strict"),fs=require("fs"),path=require("path"),vm=require("vm");
const read=f=>fs.readFileSync(path.join(__dirname,"..",f),"utf8");
const doc={},c={document:doc,console,location:{hostname:"www.bilibili.com",pathname:"/"},Node:{ELEMENT_NODE:1,TEXT_NODE:3},NodeFilter:{SHOW_TEXT:4},setTimeout,clearTimeout};
c.window=c;vm.createContext(c);
for(const f of ["settings/Regions.js","languages/regionLabels.js","dom/RegionPolicy.js","dom/DomTranslator.js","translation/TranslationManager.js"])vm.runInContext(read(f),c);
const {RegionPolicy:p,Regions:r,DomTranslator,TranslationManager}=c.BTE;
const d=DomTranslator.prototype;
const mock=(...selectors)=>({matches:s=>s.split(",").some(x=>selectors.includes(x)),closest:()=>null});
const translate=(region,text)=>TranslationManager.prototype.lookupText.call({settings:{enabled:true,targetLanguage:"en"},normalizeText:x=>x,getDictionaryTranslation:()=>null,buildResult:x=>x},text,{region},[]).result;
const tests={
dynamic(){
 for(const key of [".bili-dyn-up-list__item__name",".bili-dyn-up-list__item .user-name",".bili-dyn-up-list__item"])assert.equal(p.classify(mock(key),"dynamic"),"uploader");
 assert.equal(p.refine("uploader","全部动态",null,{closest:()=>true}),"navigation");
 assert.equal(p.refine("uploader","张三",null,mock()),"uploader");
},
player(){
 for(const key of [".bpx-player-ctrl-subtitle-setting",".bpx-player-ctrl-quality-menu-item-text"])assert.equal(p.classify(mock(key),"controls"),"playerMenu");
 assert.equal(translate("playerMenu","1080P 高码率"),"1080P High bitrate");
 assert.equal(translate("playerMenu","4K 超清"),"4K");assert.equal(translate("playerMenu","中文字幕"),"Chinese subtitles");
 assert.equal(translate("playerMenu","中文（自动生成）"),"Chinese · Auto-generated");
 assert.equal(translate("playerMenu","字幕大小"),"Subtitle size");
 assert.equal(translate("playerMenu","720P 高清"),"720P");
},
categories(){
 for(const selector of [".channel-panel__item",".channel-popover",".v-popover-content a[href*='/v/']"])assert.equal(p.classify(mock(selector),"other"),"categories");
 assert.equal(translate("categories","小剧场"),"Short dramas");assert.equal(translate("categories","生活经验"),"Life tips");
 assert.equal(translate("categories","更多"),"More");
},
scope(){
 assert.equal(r.keys.length,41);
 for(const labels of Object.values(r.labels))assert(labels.collectionTitle && labels.danmakuHeader);
 const s={regions:{episodes:"hover",controls:"translated"},areas:{},bilingual:{},plans:[{regions:{episodes:"both",controls:"original"}}]};
 r.normalize(s,false);assert.equal(s.regions.collectionTitle,"hover");assert.equal(s.regions.danmakuHeader,"translated");
 assert.equal(s.plans[0].regions.collectionTitle,"both");
 s.regions.episodes="original";s.regions.danmaku="both";r.normalize(s,false);
 assert.equal(s.regions.collectionTitle,"hover");assert.equal(s.regions.danmakuHeader,"translated");
 assert.equal(p.classify(mock(".video-pod__title"),"episodes"),"collectionTitle");
 assert.equal(p.refine("controls","弹幕列表"),"danmakuHeader");assert.equal(p.refine("comments","弹幕列表",null,mock()),"comments");
 assert.equal(translate("danmakuHeader","弹幕列表 (12)"),"Danmaku list (12)");
},
async comments(){
 for(const area of ["comments","replies"]){
  let shown,received;
  const root={isConnected:true,contains:()=>true,closest:()=>root};
  const nodes=["今天","天气好"].map(nodeValue=>({nodeValue,parentElement:root,isConnected:true}));
  doc.createTreeWalker=()=>{let i=0;return {nextNode:()=>nodes[i++]};};
  const x=Object.create(d);
  Object.assign(x,{settings:{regions:{[area]:"hover"}},elementTraits:()=>({region:area}),inlineOwners:new Map(),textState:new Map(),
    shouldSkipElement:()=>false,shouldSkipText:()=>false,targetLocale:()=>"en",canRun:()=>true,hoverTicket:1,
    showHoverTip:(_,s)=>shown=s,translationManager:{translateMany:async ([t],o)=>{received=t;assert.equal(o.region,area);return [{translation:"Nice day"}]}}});
  await x.hoverComment(root,area);assert.equal(received,"今天天气好");assert.equal(shown,"Nice day");
  shown=null;const late=x.hoverComment(root,area);x.hoverTicket++;await late;assert.equal(shown,null);
  x.settings.regions[area]="compare";
  nodes.forEach(n=>{x.textState.set(n,{applied:true,region:area,original:n.nodeValue,injectedValue:"EN"});n.nodeValue="EN"});
  await x.hoverComment(root,area);assert.equal(shown,"今天天气好");
  nodes.splice(1,0,...[" ","iPad os"," ","未译"].map(nodeValue=>({nodeValue,parentElement:root,isConnected:true})));
  await x.hoverComment(root,area);assert.equal(shown,"今天 iPad os 未译天气好");
  x.textState.clear();shown=null;await x.hoverComment(root,area);assert.equal(shown,null);
 }
 const listeners=new Set(),shadow={host:{},addEventListener:k=>listeners.add(k),removeEventListener:k=>listeners.delete(k)};
 d.shadowHover(shadow,true);assert(listeners.has("mouseover"));d.shadowHover(shadow,false);assert.equal(listeners.size,0);
},
async delay(){
 let shown=0;
 const x=Object.create(d),el={isConnected:true};
 Object.assign(x,{hoverTicket:0,hoverBound:true,handleHover:()=>shown++});
 x.queueHover({target:el});x.hideHoverTip();
 x.queueHover({target:el});await new Promise(r=>setTimeout(r,120));assert.equal(shown,0);
 await new Promise(r=>setTimeout(r,275));assert.equal(shown,1);
},
};
(async()=>{for(const [key,fn] of Object.entries(tests))if(!process.argv[2]||process.argv[2]===key){await fn();console.log("PASS RC5",key)}})().catch(e=>{console.error(e);process.exitCode=1});
