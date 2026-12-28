const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const c={Node:{TEXT_NODE:3,ELEMENT_NODE:1},console,location:{},setTimeout,clearTimeout,URL,document:{}};
c.window=c;vm.createContext(c);
for(const f of ['settings/Regions','languages/en','translation/Terms','dom/RegionPolicy','dom/DomTranslator','translation/TranslationManager','captions/CaptionManager'])
 vm.runInContext(fs.readFileSync(__dirname+'/../'+f+'.js','utf8'),c);
const {RegionPolicy:p,TranslationManager:T,CaptionManager:C,DomTranslator:D}=c.BTE;
function element(stack){
 const test=([tag,k,href],s)=>s.startsWith("a[href*='")?tag==='a' && href.includes(s.slice(9,-2)):s.startsWith('.')?k.split(/ +/).includes(s.slice(1)):
 s.startsWith('[class*=')?k.includes(s.slice(9,-2)):tag===s;
 return {matches:s=>s.split(',').some(x=>test(stack.at(-1),x)),closest:s=>stack.findLast(e=>s.split(',').some(x=>test(e,x)))};
}
const lookup=(region,text)=>T.prototype.lookupText.call({settings:{enabled:true,targetLanguage:'en'},normalizeText:x=>x,getDictionaryTranslation:x=>c.enDictionary[x],buildResult:x=>x,termCache:new Map()},text,{region},[]).result;
if(process.argv[2]){
 const data=fs.readFileSync(process.argv[2]==='/dev/stdin'?0:process.argv[2],'utf8').trim().split('\n').map(JSON.parse);
 let count=0,synopses=0,animated=0,filters=new Set(),missing=new Set();
 for(const [url,rows] of data){
  c.location=new URL('https://'+url);
  let n=0;
  for(const [text,stack] of rows){
   const k=stack.at(-1)[1],el=element(stack);
   let want;
   // This animated control draws duplicate glyphs individually, not full labels.
   if(el.closest("[class*='_tabs-v4-list_']")){animated++;continue;}
   if(el.matches('.sub-m,.filter-item,.filter-name,.filter-title')||el.closest(".sort-item,.bangumi-index-crumb,.pagelistbox,[class*='_index-v4-pill_'],[class*='_section-heading_']"))want='categories';
   else if(k==='desc'||k.includes('_card-subtitle_'))want='description';
   else if(k==='title' && (el.closest('.header-c')||url.startsWith('love.')&&!el.closest('.card-c')))want='categories';
   else if(k==='title'||k.includes('_card-title_'))want='home';
   else if(k==='pub-info')want='episodes';
   else if(k==='shadow'&&text.endsWith('次播放'))want='views';
   else continue;
   const base=stack.reduce((key,_,i)=>p.classify(element(stack.slice(0,i+1)),key),p.fallback());
   const actual=p.refine(base,text,null,el);
   assert.equal(actual,want,url+' '+k+' '+text);
   if(k==='desc' && c.location.pathname==='/movie/'){checkSynopsis(stack,text);synopses++;}
   if(want==='views'||want==='episodes')assert(lookup(actual,text),text);
   if(want==='categories'){
    filters.add(text);
    if(!lookup(actual,text))missing.add(text);
   }
   n++;
  }
  assert(n>0,url);count+=n;
 }
 console.log({pages:data.length,synopses,count,animated,filters:filters.size,missing:[...missing].join(' ')});
 if(!process.env.CLASSIFY_ONLY)assert.equal(missing.size,0);
}

c.location=new URL('https://www.bilibili.com/movie/');
checkSynopsis([['div','hot-item',''],['div','desc',''],['span','','']],'没有魔法天赋又如何');
for(const key of ['comments','username','ads','uploader','captions'])assert.equal(p.refine(key,'记录',null,element([['div','desc','']])),key);
c.location=new URL('https://www.bilibili.com/video/BV1');
assert.equal(p.refine('other','记录',null,element([['div','desc','']])),'other');
assert.equal(lookup('home','星际穿越'),'Interstellar');
assert.equal(lookup('episodes','全1集'),'1 episode');
assert.equal(lookup('episodes','更新至第12集'),'Up to Ep. 12');
assert.equal(lookup('playerMenu','自动(360P 流畅)'),'Auto (360P)');
assert.equal(lookup('other','作品分析'),'Analytics');
assert.equal(lookup('other','订阅合集'),'Subscribe');
const pref={settings:{enabled:true,targetLanguage:'en',glossary:{en:'开端=My title'}},normalizeText:x=>x,buildResult:x=>x,termCache:new Map()};
assert.equal(T.prototype.lookupText.call(pref,'开端',{region:'home'},[]).result,'My title');
console.log('PASS titles, episodes, UI and glossary priority');
const paid={engine:'youdao',youdao:{appKey:'fake',appSecret:'fake'},baidu:{appid:'fake',secret:'fake'},microsoft:{useAzure:true,apiKey:'fake'}};
const engines={google:{},microsoft:{},baidu:{},youdao:{}};
const chain=engine=>Array.from(T.prototype.resolveEngineChain.call({engines,_engineScore:()=>0},{...paid,engine},{}));
assert.deepEqual(chain('youdao'),['youdao','google']);
assert.deepEqual(chain('auto'),['google']);
assert.equal(C.prototype.hedgeEngineName.call({translationManager:{settings:paid,resolveEngineChain:()=>['youdao','baidu']}}),null);
const m={...pref,localAnswer:()=>null,officialName:()=>null,isKnownTranslated:()=>false,buildKey:x=>x,lookupCache:x=>x==='google'?'cached':undefined,fallbackSources:new Map([['youdao','google']])};
assert.equal(T.prototype.lookupText.call(m,'这是一句话',{region:'home',engine:'youdao'},['youdao','google']).result,'cached');
assert.equal(T.prototype.lookupText.call(m,'这是一句话',{region:'home',engine:'youdao',engineOnly:true},['youdao']).result,undefined);
console.log('PASS cache isolation and paid provider guards');
async function interactions(){
 const d=Object.create(D.prototype), shown=[];
 c.MutationObserver=class {observe(){}disconnect(){}};
 Object.assign(d,{settings:{regions:{captions:'hover',suggestions:'translated'}},hoverTicket:0,
  canRun:()=>true,targetLocale:()=>'en',showHoverTip:(_,s)=>shown.push(s),
  translationManager:{translateMany:async()=>[{translation:'Nice day'}]}});
 const line={isConnected:true,textContent:'好天气'};
 await d.hoverCaption(line);
 const pending=d.hoverCaption(line);line.textContent='下一句';await pending;
 c.BTE.captionOriginalFor=()=> '原文';
 d.settings.regions.captions='compare';await d.hoverCaption(line);
 assert.deepEqual(shown,['Nice day','原文']);
 const title={getAttribute:()=>'',title:''};
 d.nativeTitle=[title,'Original title'];d.restoreNativeTitle();assert.equal(title.title,'Original title');
 c.document.activeElement={matches:s=>s.includes('input.search-input-el'),value:''};
 assert.equal(d.activeSearch(),false);
 c.document.activeElement.value='电影';assert(d.activeSearch());
 c.AbortController=AbortController;c.addEventListener=()=>{};c.innerHeight=500;
 c.getComputedStyle=()=>({backgroundColor:'white',paddingRight:'0px',paddingLeft:'0px',color:'black'});
 d.shouldSkipText=()=>false;
 d.previewBox=()=>({style:{},remove(){}});
 const row=top=>({closest:s=>s.startsWith('.suggest-item,')?null:false,textContent:'电影',isConnected:true,
  getClientRects:()=>[{}],getBoundingClientRect:()=>({top,bottom:top+25,width:180,height:25,left:0})});
 const rows=[row(20),row(45)];rows.forEach(r=>d.previewSuggestion(r));
 await new Promise(resolve=>setTimeout(resolve,200));
 assert.deepEqual(rows.map(r=>d.suggestions.get(r).box.style.top),['20px','45px']);
 d.clearSuggestions();assert.equal(d.suggestions.size,0);
 console.log('PASS caption hover, stale line, native title, search guards and row positioning');
}
interactions().catch(error=>{console.error(error);process.exitCode=1});

// Replay the saved text through the real region, mode and job scheduling code.
function checkSynopsis(stack,source) {
 const card={nodeType:1}, el=element(stack),closest=el.closest;
 el.closest=s=>s.startsWith('.hot-item,') && closest(s) ? card : closest(s);
 const node={nodeValue:source,nodeType:3,isConnected:true,parentElement:el};
 const base=stack.reduce((key,_,i)=>p.classify(element(stack.slice(0,i+1)),key),p.fallback());
 let visible=false,observed;
 const x=Object.assign(Object.create(D.prototype),{
   settings:{regions:{description:'translated'},targetLanguage:'en'},
   canRun:()=>true,shouldSkipElement:()=>false,elementTraits:()=>({region:base}),
   spacingNodes:new Set(),inlineOwners:new Map(),textState:new Map(),isCreatorRoute:()=>false,
   localTime:()=>null,isStrictCreatorMode:()=>false,isTimeLikeText:()=>false,
   translationManager:{peekCached:()=>({})},textJobs:[],notePageWork:()=>{},
   lazyObserver:{},observeLazy:e=>observed=e,getPriorityBucket:e=>visible && e===card?2:0
 });
 x.processTextNode(node);assert.equal(observed,card,source);assert.equal(x.textJobs.length,0);
 visible=true;x.settings.regions.description='original';x.processTextNode(node);assert.equal(x.textJobs.length,0);
 x.settings.regions.description='translated';x.processTextNode(node);
 assert.equal(x.textJobs[0]?.source,source);assert.equal(x.textJobs[0].region,'description');
}
