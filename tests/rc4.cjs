const assert=require("node:assert/strict"),fs=require('fs'),vm=require('vm'),path=require('path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const doc={};const c={console,queueMicrotask,document:doc,location:{hostname:'www.bilibili.com',pathname:'/'},URLSearchParams,AbortController,crypto:require('crypto').webcrypto,TextEncoder,setTimeout,clearTimeout,performance};
c.window=c;vm.createContext(c);
for(const f of ['settings/Regions.js','dom/RegionPolicy.js','dom/DomTranslator.js','translation/engines/throttle.js','translation/engines/youdao.js','translation/TranslationManager.js']) vm.runInContext(read(f),c);
const r=c.BTE,d=r.DomTranslator.prototype,R=r.Regions;
const tests={
async sharedQuota(){
 const context={setTimeout,clearTimeout,AbortController,chrome:{runtime:{onMessage:{addListener(){}}}}};
 vm.createContext(context);
 vm.runInContext(read("background.js"),context);
 const controller=new AbortController(),gate=()=>context.acquireYoudao({gap:10,limit:1},controller.signal);
 const release=await gate();let admitted=false;
 const next=gate().then(done=>{admitted=true;done();});
 await new Promise(r=>setTimeout(r,35));assert(!admitted);
 release();await next;assert(admitted);
 const waiting=gate();controller.abort();await assert.rejects(waiting);
},
bindings(){
 const html=read("popup.html");
 const ids=Array.from(html.matchAll(/\bid="([^"]+)"/g),m=>m[1]);
 for(const [,id] of html.matchAll(/data-open="([^"]+)"/g))assert(ids.includes(id),id);
 for(const [,id] of read("popup.js").matchAll(/getElementById\("([^"]+)"\)/g)){
   assert(ids.includes(id),id);
 }
 for(const id of ["preference","selectionMenu","selectionToggle","youdaoQps","youdaoBatch","compare","editShortcut"])assert.equal(ids.filter(s=>s===id).length,1);
},

async 4(){
 let clock=0;
 const engine={request:async ok=>({ok}),async translate(t,o){
   clock=12;await this.request(true);o.onItem(0,"A");clock=50;await this.request(false);return ["A",null];
 }};
 const metrics=r.measureEngine(engine,()=>clock);
 await engine.translate([]);
 assert.deepEqual({...metrics()},{requests:2,failed:1,first:12,total:50,failureRate:50});
 assert(read("popup.html").includes("Auto preference"));assert(read("popup.html").includes('id="testYoudao"'));
},
async 5(){
 const engine=new r.YoudaoEngine(),options={youdaoAppKey:"dummy",youdaoAppSecret:"dummy",youdao:{batch:true,qps:10,concurrency:2},valid:()=>true};
 let count=0;
 engine.request=async(url,init)=>{
   count++;assert(url.endsWith("/v2/api"));const form=new URLSearchParams(init.body);
   assert.deepEqual(form.getAll("q"),["甲","乙"]);assert.equal(form.get("sign").length,64);
   return {ok:true,text:JSON.stringify({errorCode:"0",translateResults:[{query:"乙",translation:"B"},{query:"甲",translation:"A"}]})};
 };
 assert.equal((await engine.translate(["甲","乙"],options)).join(""),"AB");assert.equal(count,1);
 assert.equal(engine.baseIntervalMs,100);assert.equal(engine.maxConcurrent,2);
 engine.noteRateLimited();assert.equal(engine.minIntervalMs,200);assert.equal(engine.maxConcurrent,1);
 engine.noteSuccess();assert.equal(engine.maxConcurrent,2);
 const manager=Object.create(r.TranslationManager.prototype);
 const single=new r.YoudaoEngine();
 manager.settings={youdao:{appKey:"dummy",appSecret:"dummy",qps:100,concurrency:2}};
 manager.engines={youdao:single};manager.requests=new Set();manager.noteEngineResult=()=>{};
 manager.postprocessTranslationText=v=>v;c.BTE.Terms={restore:v=>v};
 let release;const events=[];
 single.translateSingle=async text=>text==="甲"?"A":new Promise(resolve=>release=()=>resolve("B"));
 const job=manager.translateBatchWithFallback(["youdao"],["甲","乙"].map(text=>({source:text,text,values:[]})),{valid:()=>true,onResult:(_,v)=>events.push(v)});
 await new Promise(resolve=>setTimeout(resolve,50));assert.deepEqual(events,["A"]);release();await job;assert.deepEqual(events,["A","B"]);
},
12(){assert(read("settings/RegionPanel.js").includes("card.open = open.has(group)"));assert(read("popup.js").includes("group.open=false"));},
11(){assert(read("settings/RegionPanel.js").includes("保存当前自定义为预设"));},
10(){assert(JSON.parse(read("manifest.json")).commands["toggle-translation"]);assert(read("popup.js").includes("chrome://extensions/shortcuts"));assert(read("background.js").includes("enabled: !s.enabled"));},
9(){const h=read("popup.html");assert(h.includes('data-open="panelSelection"'));assert(h.split('id="panelSelection"')[1].split('id="panelExclude"')[0].includes('id="selectionToggle"'));assert.equal(h.match(/id="selectionToggle"/g).length,1);},
8(){for(const k of R.groups.metadata)assert.equal(R.allowed(k).join(","),"original,translated");
 const s={regions:{views:"hover",date:"compare"},areas:{},bilingual:{}};R.normalize(s,false);assert.equal(s.regions.views,"original");assert.equal(s.regions.date,"translated");},
7(){for(const key of R.keys)for(const mode of R.allowed(key)){
 const value=d.modeFor.call({settings:{regions:{[key]:mode}}},key);
 assert.equal(value,mode==="both"?"stacked":["translated","compare"].includes(mode)?"off":null,key);
 }
 const node={nodeType:3,nodeValue:"Reader"};c.Node={TEXT_NODE:3,ELEMENT_NODE:1};c.NodeFilter={SHOW_TEXT:4};
 const el={nodeType:1,textContent:"Reader",childNodes:[node],closest:()=>null,querySelector:()=>null};node.parentElement=el;
 doc.createTreeWalker=()=>({nextNode:()=>node});
 const x=Object.create(d);let shown;
 Object.assign(x,{hideHoverTip(){},canRun:()=>true,settings:{regions:{username:"compare"}},elementTraits:()=>({region:"username"}),inlineOwners:new Map(),textState:new Map([[node,{applied:true,lastMode:"off",region:"username",lastSource:"用户甲",injectedValue:"Reader"}]]),showHoverTip:(_,s)=>shown=s});
 x.handleHover({target:el});assert.equal(shown,"用户甲");},
6(){const host={elementTraits:()=>({region:"episodes"})};assert.equal(d.regionFor.call(host,{closest:()=>true},"订阅合集"),"other");
 const tm={normalizeText:x=>x,settings:{enabled:true,targetLanguage:"en"},buildResult:t=>t};
 assert.equal(r.TranslationManager.prototype.lookupText.call(tm,"订阅合集",{region:"other"},[]).result,"Subscribe");},
1(){
 const el={getAttribute:()=>null,matches:s=>s.split(',').includes('bili-comment-box')};
 assert(d.elementTraits(el).owned);
 assert(d.elementTraits({...el,parentElement:el,matches:()=>false}).owned);
},
2(){
 const rows=Array.from({length:25},()=>({closest:()=>list})),list={getClientRects:()=>[],querySelectorAll:()=>rows};
 const priority=i=>d.danmakuPriority.call({getPriorityBucket:()=>0},{closest:()=>rows[i]});
 assert.equal(priority(0),1);assert.equal(priority(24),0);assert.equal(priority(30),2);
},
3(){
 for(const p of R.presets)assert.equal(R.preset(p).suggestions,'original');
 doc.activeElement={matches:()=>true,value:" "};assert(!d.activeSearch());doc.activeElement.value="电影";assert(d.activeSearch());
},
};
(async()=>{for(const [n,test] of Object.entries(tests))if(!process.argv[2]||process.argv[2]===n){await test();console.log("PASS RC4",n)}})().catch(e=>{console.error(e);process.exitCode=1});
