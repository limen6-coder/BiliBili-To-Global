const fs=require('fs'),vm=require('vm'),assert=require('assert');
const read=s=>fs.readFileSync(require('path').join(__dirname,'..',s),'utf8'), tick=()=>new Promise(r=>setImmediate(r));
const files=JSON.parse(read('manifest.json')).content_scripts[0].js;
async function startup(order) {
 const get=[],ev={},log=[];
 const mockStorage={get(keys,cb){get.push(()=>cb({}))},set(payload,cb){cb()}};
 const ctx=vm.createContext({console,location:{href:'https://www.bilibili.com/',hostname:'www.bilibili.com',pathname:'/'},navigator:{onLine:true},history:{pushState(){},replaceState(){}}, addEventListener(){},dispatchEvent(){},setInterval:()=>1,clearInterval(){},setTimeout,clearTimeout,URL,
 document:{readyState:'loading',body:order==='body-ready'?{}:null,head:{appendChild(){}},querySelector(){return null},createElement(){return {setAttribute(){}}},addEventListener(k,fn){ev[k]=fn}},
 chrome:{storage:{sync:mockStorage,local:mockStorage,onChanged:{addListener(){}}},runtime:{id:"test",onMessage:{addListener(){log.push('messages registered')}}}}});
 ctx.window=ctx.self=ctx.top=ctx;
 for (const file of files) {
  if(file==='main.js'){
   const r=ctx.BTE;
   r.CaptionManager.prototype.injectStyles=r.DomTranslator.prototype.injectStyles=()=>{};
   r.DomTranslator.prototype.start=()=>log.push('DOM started');
   r.CaptionManager.prototype.updateSettings=()=>log.push('captions settings');
  }
  vm.runInContext(read(file),ctx,{filename:file});
 }
 const flush=async()=>{for(let i=0;i<10;i++){get.splice(0).forEach(f=>f());await tick()}};
 const begin=()=>ev.DOMContentLoaded().catch(e=>log.push(e.stack.split('\n').slice(0,2).join(' ')));
 if(order==='normal'||order==='body-ready')await flush();
 if(order==='body-ready')assert(log.includes('DOM started'));
 const p=begin();
 if(order==='reordered'){
  const early=get.splice(0,2);await flush();log.push('releasing first two storage callbacks');early.forEach(f=>f());
 }
 await flush();await p;
 console.log(order,log);
 assert.equal(log.filter(x=>x==='DOM started').length,1);assert.equal(log.filter(x=>x==='messages registered').length,1);
}

function install(scripts, extra={}) {
 const ctx=vm.createContext({console,URL,Date,setTimeout,clearTimeout,AbortController,
  location:{href:'https://www.bilibili.com/',hostname:'www.bilibili.com',pathname:'/'},
  navigator:{language:"zh-CN"}, document:{addEventListener(){},querySelector(){return null},getElementById(){}},
  ...extra});
 ctx.window=ctx.self=ctx.top=ctx;
 for(const file of scripts) vm.runInContext(read(file),ctx,{filename:file});
 return ctx;
}

async function storage() {
 const db={sync:{},local:{}}, commits=[],readers=[],listeners=[];
 let fail=false,shortcut;
 const area=name=>({
   get(k,cb){setImmediate(()=>cb(structuredClone(db[name])))},
   set(d,cb){
     if (fail && name==='sync') {
       chrome.runtime.lastError={message:'Quota exceeded'};cb();delete chrome.runtime.lastError;return;
     }
     if(name==='sync') commits.push(d);
     Object.assign(db[name],structuredClone(d));
     for(const fn of readers) fn(d,name);
     cb();
   }
 });
 const chrome={storage:{sync:area('sync'),local:area('local'),onChanged:{addListener(fn){readers.push(fn)}}},
    commands:{onCommand:{addListener(fn){shortcut=fn}}},
    runtime:{id:'id',getURL:s=>'chrome-extension://id/'+s,onMessage:{addListener(fn){listeners.push(fn)}},
      sendMessage(msg,cb){assert(listeners.some(fn=>fn(msg,{id:'id',url:this.getURL('popup.html')},cb)===true))}
    }};
 const scripts=['settings/Regions.js','settings/Settings.js'];
 // Worker without a window, then several independent popup / frame contexts.
 const worker=vm.createContext({console,chrome});
 for(const file of [...scripts,'translation/cacheStore.js','background.js'])vm.runInContext(read(file),worker,{filename:file});
 const spawn=()=>new (install(scripts,{chrome}).BTE.SettingsManager)();
 const a=spawn(),b=spawn(),frames=Array.from({length:6},spawn);
 await Promise.all([a,b,...frames].map(m=>m.initialize()));
 assert.equal(commits.length,0);
 await Promise.all([a.update({regions:{comments:'original'}}), b.update({regions:{username:'hover'}})]);
 await tick();await tick();
 for(const frame of frames){
   assert.equal(frame.getSettings().regions.comments,'original');assert.equal(frame.getSettings().regions.username,'hover');
 }
 assert.equal(commits.length,2);
 await a.update({glossary:{en:'三连 = Triple'},deepl:{apiKey:'fake-for-test'}});
 assert.equal(commits.length,2);assert(!JSON.stringify(db.sync).includes('fake-for-test'));
 assert.equal(db.local.bteTermsV1.en,'三连 = Triple');assert.equal(db.local.bteDeepLApiKey,'fake-for-test');
 assert(!listeners.some(fn=>fn({type:'bte:save',patch:{enabled:false}},{id:'id',url:'https://www.bilibili.com/'},()=>{})===true));
 await a.update({plans:[{id:"saved",name:"Study",regions:a.getSettings().regions}],planId:"saved",packs:[{lang:"en",enabled:true,text:"消息 = My Inbox"}]});
 const fresh=await spawn().initialize();
 assert.equal(fresh.plans[0].id,fresh.planId);assert.equal(fresh.packs[0].text,"消息 = My Inbox");
 assert(!db.sync.bteSettingsV2.plans && !db.sync.bteSettingsV2.planId);
 fail=true;await assert.rejects(a.update({enabled:false}),/Quota/);fail=false;
 shortcut('toggle-translation');await tick();await tick();await tick();await tick();
 assert.equal(db.sync.bteSettingsV2.enabled,false);
 assert.equal(commits.length,3);
 db.sync.bteSettingsV2={areas:{comments:false,page:true,danmaku:false,captions:true},bilingual:{page:'sideBySide'}};
 const legacy=await spawn().initialize();
 db.sync.bteSettingsV2={regions:{video:"translated",comments:"original",captions:"translated"},learn:{hoverTranslate:true,fitText:true,blurCaption:true}};
 const migrated=await spawn().initialize();
 assert.equal(migrated.regions.video,"compare");assert.equal(migrated.regions.comments,"original");
 assert(migrated.areas.captions);assert.equal(migrated.regions.captions,"compare");
 assert.deepEqual(Object.keys(migrated.learn),["properNouns"]);assert.equal(migrated.learn.properNouns,false);

 assert.equal(legacy.regions.comments,'original');assert.equal(legacy.regions.replies,'original');
 assert.equal(legacy.regions.video,'both');assert.equal(legacy.regions.username,'original');
 assert.equal(legacy.regions.captions,'translated');
 console.log('PASS storage serialization, 6 frames, permissions, failure reporting, migration, shortcut, local glossary');
}

async function engines(){
 const c=install([...files.slice(0,-1),'languages/regionLabels.js']);
 const r=c.BTE,manager=new r.SettingsManager(),s=await manager.initialize(),tm=new r.TranslationManager(manager);
 assert.equal(r.Regions.keys.length,41);
 for(const lang of Object.keys(r.Regions.labels)){
    for(const key of [...r.Regions.keys,...r.Regions.modes,...r.Regions.presets])assert(r.Regions.labels[lang][key]);
 }
 assert.equal(Object.keys(r.Regions.labels).length,11);
 for(const key of ['published','date','relative','username','uploader','mention','controls','playerMenu','captions','tab','other'])assert.equal(s.regions[key],'original',key);
 assert.equal(s.regions.video,'translated');
 tm.warmUpEngines=()=>{};tm.ensurePersistentCache=()=>Promise.resolve();
 await tm.initialize();
 tm.settings.cache.enabled=false;
 tm.settings.glossary.en='三连 = Triple\n保护';
 tm.settings.learn.properNouns=false;tm.properNouns.setEnabled(false);
 const calls=[];
 tm.engines.microsoft.translate=async()=>{calls.push('ms');throw Error('test offline')};
 tm.engines.google.translate=async texts=>{calls.push(['google',...texts]);return texts.map(t=>t.replace('点击','Click ').replace('再见','Bye').replace('测试标题','Test title'))};
 tm.engines.yandex.translate=()=>{throw Error('unexpected')};
 const opts={region:'video',area:'page'};
 const input=['点击三连','测试标题','测试标题','保护'];
 const results=await tm.translateMany(input,opts);
 assert.deepEqual(Array.from(results,i=>i.translation),['Click Triple','Test title','Test title','保护']);
 assert.equal(results[0].engine,'google');assert.equal(calls.length,2);assert.equal(calls[1].length,3);
 assert(!calls[1].join().includes('三连'));assert.notEqual(tm.resolveEngineChain(tm.settings,opts)[0],'microsoft');
 assert.equal(r.Terms.restore('oops',['Amy']),null);assert.equal(r.Terms.restore('ZXQ0QXZ ZXQ0QXZ',['Amy']),null);
 const item=r.Terms.prepare('看@小明。 https://example.com 👀',r.Terms.compile(''),false);
 assert.equal(item.values.length,3);assert.equal(r.Terms.restore(item.body,item.values),'看@小明。 https://example.com 👀');
 tm.settings.cache.enabled=true;
 const one={...opts,engineOnly:true,engine:'google'};
 const warmBefore=calls.length;
 await tm.translateMany(['点击三连'],one);
 const warm=await tm.translateMany(['点击三连'],one);
 assert.equal(warm[0].translation,"Click Triple");assert.equal(warm[0].fromCache,true);
 assert.equal(calls.length,warmBefore+1);
 const manualFallback={...opts,engine:'microsoft'};
 const beforeFallback=calls.length;
 const firstFallback=await tm.translateMany(['测试标题二'],manualFallback);
 assert.equal(firstFallback[0].engine,'google');
 assert.equal(calls.length,beforeFallback+2);
 const repeated=await tm.translateMany(['测试标题二'],manualFallback);
 assert.equal(repeated[0].fromCache,true);
 assert.equal(repeated[0].engine,'google');
 assert.equal(calls.length,beforeFallback+2);
 console.log("PASS repeated manual fallback avoids both network calls");
 tm.settings.cache.enabled=false;
 let count=0;
 const google=new r.GoogleEngine();
 google.requestTranslation=async()=>{count++;return 'lost'};
 await assert.rejects(google.translateGroup(['甲','乙','丙'],'auto','en'),/boundaries/);assert.equal(count,1);
 await assert.rejects(google.schedule(()=>{throw Error('sent')},1,()=>false),/Cancelled/);
 let unblock,dispatched=0;
 tm.engines.google.translate=texts=>new Promise(resolve=>{dispatched++;unblock=()=>resolve(texts.map(()=> 'Bye'))});
 const manual={...opts,engineOnly:true,engine:'google'};
 const p=tm.translateMany(['再见朋友'],manual),q=tm.translateMany(['再见朋友'],manual);
 await tick();assert.equal(dispatched,1);unblock();assert.equal((await p)[0].translation,'Bye');assert.equal((await q)[0].translation,'Bye');
 const delayed=tm.translateMany(['中文标题'],manual);await tick();
 manager.emit({...tm.settings,enabled:false});unblock();assert.equal((await delayed)[0].translation,null);
 assert.equal((await tm.translateMany(['关闭'],opts))[0].translation,null);assert.equal(dispatched,2);
 console.log('PASS 41 regions, 11 label sets, terms, engine fallback, boundary checks, deduplication, stale cancellation');
}
async function responses() {
  const c=install(files.slice(0,-1),{URLSearchParams,AbortSignal,setTimeout(fn,ms){
    // Preserve the production deadline check while advancing only the provider timer.
    if(ms===4800)return setTimeout(fn,12);
    return setTimeout(fn,ms);
  }});
  const r=c.BTE,sm=new r.SettingsManager();
  const tm=new r.TranslationManager(sm);
  tm.warmUpEngines=()=>{};tm.ensurePersistentCache=()=>Promise.resolve();
  await tm.initialize();
  assert(!JSON.parse(read("manifest.json")).background.scripts);
  assert.equal(r.Regions.preset("immersion").danmaku,"translated");
  assert.equal(r.Regions.preset("full").inputPreview,"original");
  tm.settings.packs=[{enabled:true,lang:"en",text:"消息 = Pack\n测试包 = First"},{enabled:true,lang:"en",text:"测试包 = Second"}];
  tm.settings.glossary={en:"消息 = Personal"};
  const lookup=(v,region)=>tm.lookupText(v,{region},[]).result.translation;
  assert.equal(lookup("消息","navigation"),"Inbox");
  assert.equal(lookup("消息","comments"),"Personal");
  assert.equal(lookup("测试包","comments"),"First");
  assert.equal(tm.resolveEngineChain({...tm.settings,engine:"auto",preferredEngines:{en:"google"}},{})[0],"google");
  const g=new r.GoogleEngine();
  g.directFetch=async()=>{throw Error("timeout")};g.backgroundFetch=async()=>42;
  assert.equal(await g.fetchResponse("test",{}),42);
  const ctl=new AbortController(),valid=Object.assign(()=>!ctl.signal.aborted,{signal:ctl.signal}),engine={maxConcurrent:1};
  const blocked=r.RateGovernor.schedule(engine,()=>new Promise(()=>{}),1,valid);
  await tick();
  const queued=r.RateGovernor.schedule(engine,()=>9,1,()=>true);
  ctl.abort();await assert.rejects(blocked);assert.equal(await queued,9);
  console.log("PASS RC2 presets, glossary isolation, preferred provider, background retry and cancellation");
  const inputs=['慢慢练习','不要着急'];
  const answers=['Practice slowly.',"Take your time."];
  const ms=tm.engines.microsoft;
  ms.ensureToken=async()=> 'test';
  ms.request=async(url,req)=>{
    assert(url.includes('to=en'));assert(url.includes('from=zh-Hans'));
    assert.deepEqual(JSON.parse(req.body),inputs.map(Text=>({Text})));
    return {ok:true,status:200,text:JSON.stringify(answers.map(text=>({translations:[{text}]})))};
  };
  assert.deepEqual(Array.from(await ms.translate(inputs,{targetLanguage:'en',sourceLanguage:'zh-CN'})),answers);
  ms.request=async()=>({ok:true,status:200,text:"[]"});
  await assert.rejects(ms.performTranslateRequest('',inputs,{}),/count mismatch/);
  const google=tm.engines.google;
  let sent=0;
  google.directFetch=async()=>{
    sent++;
    return {ok:true,status:200,text:JSON.stringify([[[answers.join(google.separator)]]])};
  };
  ms.translate=()=>new Promise(()=>{});
  const options={area:'page',region:'home'};
  const out=await tm.translateMany(inputs,options);
  assert.deepEqual(Array.from(out,i=>i.translation),answers);
  assert.equal(tm.getEngineStatus().active,'google');
  assert.equal(tm.getEngineStatus().reason,'timeout');
  assert(tm._health('microsoft').cooldownUntil>Date.now());
  assert.equal(tm.peekCached(inputs[0],options).engine,'google');
  const second=await tm.translateMany(inputs,options);
  assert.equal(second[0].fromCache,true);assert.equal(sent,1);
  const y=tm.engines.yandex;
  y.request=async()=>({ok:true,status:200,text:JSON.stringify({text:answers,code:200})});
  assert.deepEqual(Array.from(await y.translateGroup(inputs,'zh-en',false)),answers);
  y.request=async()=>({ok:true,status:200,text:JSON.stringify({text:answers.slice(0,1),code:200})});
  await assert.rejects(y.translateGroup(inputs,'zh-en',false),/count mismatch/);
  tm.destroy();
  console.log('PASS structured responses, timeout fallback, provider attribution, cache reuse, mismatched result counts');
}

async function panel(){
 const nodes=new Map(),names=["Study","Study 2","Read"];
 class Element {
   constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.classList={toggle(){}}}
   set id(id){nodes.set(id,this)}
   get options(){return this.children}
   appendChild(e){this.children.push(e);e.parent=this}
   replaceChildren(){this.children=[]}
   remove(){this.parent.children=this.parent.children.filter(x=>x!==this)}
   querySelector(tag){return this.children.find(x=>x.tag===tag)}
   querySelectorAll(){return []}
   setAttribute(){}
   addEventListener(name,cb){this["on"+name]=cb}
   click(){return this.onclick?.()}
 }
 const get=id=>{if(!nodes.has(id))new Element().id=id;return nodes.get(id)};
 const document={getElementById:get,querySelectorAll:()=>[],createElement:t=>new Element(t)};
 const {BTE:r}=install(["settings/Regions.js","settings/Settings.js","languages/regionLabels.js","dom/SelectionTranslator.js","settings/RegionPanel.js"],
 {document,prompt:()=>names.shift(),crypto:require("crypto"),confirm:()=>true});
 let s=await new r.SettingsManager().initialize();
 const render=r.Regions.mount(p=>{s={...s,...structuredClone(p)};render(s);return true});
 const change=(id,value)=>{get(id).value=value;get(id).onchange()};
 render(s);
 assert.equal(get("region-video").options.length,5);
 assert.equal(get("region-controls").options.length,4);
 change("regionPreset","immersion");get("plans").children[0].click();
 const first=s.planId;assert(first);
 get("plans").children[1].click();assert.equal(s.plans[0].name,"Study 2");
 change("regionPreset","content");get("plans").children[0].click();assert.equal(s.plans.length,2);
 change("regionPreset",first);assert.equal(s.regions.danmaku,"translated");
 get("packs").children[1].click();
 const file=get("packs").querySelector("input");
 file.files=[{name:"sample.txt",size:50,text:async()=>"直播 Live\n消息 My Inbox\n"}];
 await file.onchange();
 assert.equal(s.packs[0].text,"直播 = Live\n消息 = My Inbox");
 const {parseLine,displayTerms}=r.Regions.termFormat;
 for(const sample of ["消息 = My Inbox","消息 My Inbox","消息=My Inbox","消息\tMy Inbox"]){
   assert.deepEqual(Array.from(parseLine(sample)),["消息","My Inbox"]);
 }
 assert.equal(parseLine("词条 ="),null);
 assert.equal(displayTerms(s.packs[0].text),"直播 Live\n消息 My Inbox");
 for(const v of ["哔哩哔哩","消息 = My Inbox","GPT 6 = Astra","New York"]){
   const [key,value]=parseLine(displayTerms(v));
   assert.equal(key,v.split("=")[0].trim());assert.equal(value,v.split("=")[1]?.trim()||key);
 }
 const terms=get("regionTerms");
 terms.value="消息 My Inbox\n直播 = Live\n原神";terms.oninput();
 await get("regionSave").click();assert.equal(s.glossary.en,"消息 = My Inbox\n直播 = Live\n原神 = 原神");
 assert.equal(terms.value,"消息 My Inbox\n直播 Live\n原神");
 change("region-video","compare");assert.equal(s.regions.video,"compare");
 const proto=install([...files.slice(0,-1)]).BTE.DomTranslator.prototype;
 assert.equal(proto.modeFor.call({settings:s},"video"),"off");
 assert.equal(proto.modeFor.call({settings:{regions:{video:"hover"}}},"video"),null);
 console.log("PASS RC3 mode migration, compare rendering, TXT round trips and legacy dictionary");
 terms.value="学习 = Study";terms.oninput();
 render({...s,targetLanguage:"ja"});assert.equal(terms.value,"");render(s);assert.equal(terms.value,"学习 = Study");
 console.log("PASS simulated panel, preset save/rename/switch, TXT import, glossary drafts");
}

async function verify() {
 const labels=Array.from(read("languages/en.js").matchAll(/^  "([^"]+)":/gm),m=>m[1]);
 assert.equal(labels.length,new Set(labels).size,"duplicate English interface keys");
 const manifest=JSON.parse(read('manifest.json'));
 const scripts=new Set([...files,...manifest.content_scripts[1].js,manifest.background.service_worker,...Array.from(read('popup.html').matchAll(/<script src="([^"]+)"/g),x=>x[1])]);
 for (const path of scripts) new vm.Script(read(path),{filename:path});
 console.log('PASS parsed',scripts.size,'extension scripts');
 for(const n of ['normal','overlap-FIFO','reordered','body-ready'])await startup(n);
 await storage();await panel();await engines();await responses();
}
verify().catch(e=>{console.error(e);process.exitCode=1});
