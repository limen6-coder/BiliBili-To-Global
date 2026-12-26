// Run this file via smoke.html. There is no network and no extension storage.
(async function () {
  const $ = selector => document.querySelector(selector);
  const result = $("#result");
  const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
  const shadow = $("bili-comments").attachShadow({mode:"open"});
  shadow.innerHTML = '<bili-comment-user-info>用户甲</bili-comment-user-info> <span class="reply-content">评论正文</span> <a class="at-user">@用户乙</a> <bili-comment-reply-renderer>一条回复</bili-comment-reply-renderer>';
  const dictionary = {"练习自由轮滑":"Practice free skating","视频标题":"Video title","视频简介":"Video details","评论正文":"A comment","一条回复":"A reply","张三":"Zhang San","用户甲":"Reader","播放":"Play","画质":"Quality","测试网页":"Web test","变化中":"Obsolete"};
  const calls = [];
  let release, assertions=0;
  function check(ok, description) {
    if (!ok) throw Error(description+' / '+JSON.stringify(calls.slice(-10)));
    assertions++;
  }
  const fake = {
    peekCached:()=>({}),
    translateMany: async (texts,opt) => {
      calls.push(...texts);
      if (texts.includes('变化中')) await new Promise(r=>{release=r});
      return texts.map(source=>{
        const translation=dictionary[source] || 'UNEXPECTED';
        opt.onPartial?.({source,translation});return {translation};
      });
    }
  };
  const sm = new BTE.SettingsManager();
  const dom = new BTE.DomTranslator(fake,sm);
  let s=await sm.initialize();
  await dom.initialize();
  const update = patch=>{
    s={...s,regions:{...s.regions,...patch}};BTE.Regions.normalize(s,false);dom.updateSettings(s);
  };
  const home=$('#home'),bold=$('em'),user=shadow.querySelector('bili-comment-user-info');
  const comment=shadow.querySelector('.reply-content'),reply=shadow.querySelector('bili-comment-reply-renderer');
  const time=$('.bili-video-card__info--date'),up=$('.bili-video-card__info--author');
  const control=$('button');
  let clicks=0;home.onclick=e=>{e.preventDefault();clicks++};
  try {
    update({});
    await wait(120);
    check(home.textContent==='Practice free skating' && home.title==='Practice free skating','inline translation + title attribute');
    check(calls.includes('练习自由轮滑') && !calls.includes('自由'),'complete sentence');
    home.click();check(clicks===1 && $('em')===bold && home.getAttribute('href')==='#watch','preserve markup and interactions');
    check(comment.textContent==='A comment' && reply.textContent==='A reply','shadow comments');
    check(user.textContent==='用户甲' && up.textContent==='张三' && time.textContent==='· 3小时前','identity and time');
    check(control.textContent==='播放' && control.getAttribute('aria-label')==='播放','player control untouched');
    check(!calls.some(t=>/用户|张三|播放|时间|小时前|画质|输入|2026/.test(t)), 'exclude prior to translation');
    check(document.title==='测试网页','tab title excluded');
    const priorReplies = calls.filter(t=>t==="一条回复").length;
    update({home:'both',comments:'original',relative:'translated',date:'translated',controls:'translated',tab:'translated'});
    check(comment.textContent==='评论正文', 'immediate restore');
    await wait(100);
    check(home.querySelectorAll('.bte-bilingual').length===1 && home.textContent.includes('练习自由轮滑'),'one bilingual span');
    check(reply.textContent==='A reply','reply independent from parent');
    check(calls.filter(t=>t==='一条回复').length===priorReplies,'no repeat requests for unchanged text');
    check(time.textContent.includes('3 hours ago') && $('.date').textContent.includes('Dec') && $('time').textContent==='2026-12-26 16:00','separate date and time');
    check(control.textContent==='Play' && control.getAttribute('aria-label')==='Play' && $('.bpx-player-setting-wrap').textContent==='画质','controls separate from menus');
    check(document.title==='Web test','tab translated on request');
    update({home:'original',controls:'original',tab:'original',username:'hover',relative:'original'});
    await wait(100);
    check(home.textContent==='练习自由轮滑' && home.title==='练习自由轮滑' && !home.querySelector('.bte-bilingual'),'restore inline and attribute');
    check(document.title==='测试网页' && time.textContent==='· 3小时前' && control.getAttribute('aria-label')==='播放','restore status and attributes');
    user.dispatchEvent(new MouseEvent('mouseover',{bubbles:true,composed:true}));
    await wait(450);
    check(dom.hoverTip?.textContent==='Reader' && user.textContent==='用户甲','hover only');
    user.dispatchEvent(new MouseEvent('mouseout',{bubbles:true,composed:true}));
    check(dom.hoverTip.style.display==='none','dismiss hover');
    update({comments:'hover',replies:'compare'});await wait(100);
    comment.dispatchEvent(new MouseEvent('mouseover',{bubbles:true,composed:false}));
    await wait(120);check(dom.hoverTip.style.display==='none','ignore passing hover');
    await wait(330);check(dom.hoverTip.textContent==='A comment'&&comment.textContent==='评论正文','shadow hover comment');
    comment.dispatchEvent(new MouseEvent('mouseout',{bubbles:true,composed:false}));
    reply.dispatchEvent(new MouseEvent('mouseover',{bubbles:true,composed:false}));
    await wait(450);check(dom.hoverTip.textContent==='一条回复'&&reply.textContent==='A reply','shadow compare reply');
    reply.dispatchEvent(new MouseEvent('mouseout',{bubbles:true,composed:false}));
    const desc=$('.desc-info-text');
    desc.textContent='变化中';
    await wait(75);check(!!release,'delayed request began');
    update({description:'original'});release();await wait(90);
    check(desc.textContent==='变化中','late response discarded');
    update({home:'translated'});await wait(90);
    check(home.textContent==='Practice free skating','reactivate without reload');
    s={...s,selectionEnabled:true};
    dom.updateSettings(s);
    const sel=window.getSelection(),range=document.createRange();
    range.selectNodeContents(up);sel.removeAllRanges();sel.addRange(range);
    const n=calls.length;
    const selection=dom.selection.read({target:up});
    dom.selection.show(selection);
    check(!!document.querySelector(".bte-selection button") && calls.length===n,"selection never auto-sent");
    await dom.selection.show(selection,true);
    check(document.querySelector(".bte-selection .bte-result")?.textContent==="Zhang San" && up.textContent==="张三","manual selection translation");
    check(!dom.selection.read({target:document.querySelector("[contenteditable]")}),"editable exclusion");
    document.querySelector(".bte-selection button").click();
    check(!document.querySelector(".bte-selection"),"close selection result");
    const list=document.createElement("div");
    list.className="bpx-player-container";
    list.innerHTML='<div class="bui-danmaku-list-row"><span class="dm-info-dm">评论正文</span></div><div data-extension-id="abc">视频标题</div>';
    document.body.append(list);update({danmaku:"translated",controls:"original"});await wait(250);
    check(list.querySelector(".dm-info-dm").textContent==="A comment","danmaku list");
    check(list.lastChild.textContent==="视频标题","foreign extension");
    update({danmaku:"original"});await wait(90);
    check(list.querySelector(".dm-info-dm").textContent==="评论正文","list restoration");
    sel.removeAllRanges();
    dom.stop({restore:true});
    check(!document.querySelector(".bte-selection"),"dismiss on disable");
    check(home.textContent==='练习自由轮滑' && bold.textContent==='自由' && comment.textContent==='评论正文' && !document.querySelector('.bte-bilingual'),'exact restoration');
    result.textContent='PASS · '+assertions+' checks · DOM, shadow roots, controls, rollback and late responses';
    document.title='PASS · BTE DOM '+assertions;
  } catch (err) {
    dom.stop({restore:true});
    document.title='FAIL · BTE DOM '+assertions;
    result.style.color='crimson'; result.textContent=document.title+'\n'+err.stack;
  }
})();
