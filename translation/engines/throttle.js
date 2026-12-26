(function () {
  const ROOT = (window.BTE = window.BTE || {});

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  ROOT.isExtensionAlive = function isExtensionAlive() {
    try {
      return !!(typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id);
    } catch (_error) {
      return false;
    }
  };

  ROOT.transport=async function(url,init={},timeoutMs=3200,workerOnly=false){
    const {signal,...options}=init;
    signal?.throwIfAborted();
    if(ROOT.isExtensionAlive() && chrome.runtime.sendMessage){
      const requestId=crypto.randomUUID();
      const cancel=()=>chrome.runtime.sendMessage({type:"bte:abort",payload:{requestId}},()=>void chrome.runtime.lastError);
      signal?.addEventListener("abort",cancel,{once:true});
      try {
        const result=await new Promise((resolve,reject)=>chrome.runtime.sendMessage({
          type:"bte:bgFetch",payload:{...options,requestId,url,timeoutMs}
        },reply=>chrome.runtime.lastError||!reply?reject(Error("Worker unavailable")):resolve(reply)));
        signal?.throwIfAborted();
        return result;
      } catch(error){
        if(workerOnly||signal?.aborted)throw error;
      } finally {signal?.removeEventListener("abort",cancel);}
    }
    if(workerOnly)throw Error("Worker unavailable");
    const deadline=AbortSignal.timeout(timeoutMs);
    const res=await fetch(url,{...options,signal:signal?AbortSignal.any([signal,deadline]):deadline});
    return {ok:res.ok,status:res.status,statusText:res.statusText,text:await res.text()};
  };

  function execute(item){
    const signal=item.valid?.signal;
    if(!signal)return item.task();
    signal.throwIfAborted();
    let abort;
    const stopped=new Promise((_,reject)=>{
      abort=()=>reject(Error("Cancelled"));
      signal.addEventListener("abort",abort,{once:true});
    });
    return Promise.race([stopped,Promise.resolve().then(()=>{
      signal.throwIfAborted();return item.task();
    })]).finally(()=>signal.removeEventListener("abort",abort));
  }

  // No source text, credentials or URLs are kept in statistics.
  ROOT.measureEngine=function(engine, clock=()=>Date.now()){
    const stats={requests:0,failed:0,first:null,total:0};
    let start=null;
    const begin=()=>{if(start===null)start=clock();};
    const finish=()=>{stats.total=Math.max(0,clock()-start);};
    const hit=value=>{if(value && stats.first===null)stats.first=Math.max(0,clock()-start);};
    for(const method of ["request","directFetch","backgroundFetch"]){
      const send=engine[method];if(typeof send!=="function")continue;
      engine[method]=async function(...args){
        // Token requests count when part of translation, not a standalone warm-up.
        if(start===null)return send.apply(this,args);
        stats.requests++;
        try{
          const response=await send.apply(this,args);
          let error=!response?.ok;
          if(!error && engine.name==="youdao"){
            try{const result=JSON.parse(response.text);error=String(result.errorCode)!=="0"||!!result.errorIndex?.length;}catch{error=true;}
          }
          if(error)stats.failed++;
          return response;
        }catch(e){stats.failed++;throw e;}
        finally{finish();}
      };
    }
    const translate=engine.translate;
    engine.translate=async function(texts,opts={}){
      begin();
      try{
        const out=await translate.call(this,texts,{...opts,onItem(i,v){hit(v);opts.onItem?.(i,v);}});
        hit(out?.some(Boolean));return out;
      }finally{finish();}
    };
    return ()=>({...stats,failureRate:stats.requests?Math.round(100*stats.failed/stats.requests):null});
  };

  const RateGovernor = {
    rateLimited(engine) {
      engine.consecutiveFailures = Math.min((engine.consecutiveFailures || 0) + 1, 6);
      engine.minIntervalMs = Math.min(
        engine.maxIntervalMs,
        Math.max(engine.minIntervalMs * 2, engine.baseIntervalMs * 2)
      );
    },

    success(engine) {
      engine.consecutiveFailures = 0;
      if (engine.minIntervalMs > engine.baseIntervalMs) {
        const step = Math.max(engine._recoveryStepMs || 20, Math.round(engine.minIntervalMs * 0.25));
        engine.minIntervalMs = Math.max(engine.baseIntervalMs, engine.minIntervalMs - step);
      }
    },

    jitter(engine) {
      if (!(engine.baseIntervalMs > 0) || engine.minIntervalMs <= engine.baseIntervalMs) return 0;
      return Math.random() * engine.minIntervalMs * 0.25;
    },

    schedule(engine, task, priority, valid) {
      if (!engine._pq) engine._pq = [];
      return new Promise((resolve, reject) => {
        engine._pq.push({
          task, valid,
          priority: Number(priority) || 0,
          seq: (engine._pqSeq = (engine._pqSeq || 0) + 1),
          resolve,
          reject,
        });
        this._pump(engine);
      });
    },

    maxConcurrent(engine) {
      if (engine.maxConcurrent > 0) return engine.maxConcurrent;
      return engine.consecutiveFailures > 0 ? 1 : 4;
    },

    async _pump(engine) {
      if (engine._pqPumping) return;
      engine._pqPumping = true;
      try {
        const queue = engine._pq;
        while (queue && queue.length) {
          let best = 0;
          for (let i = 1; i < queue.length; i += 1) {
            if (
              queue[i].priority > queue[best].priority ||
              (queue[i].priority === queue[best].priority && queue[i].seq < queue[best].seq)
            ) {
              best = i;
            }
          }
          const capacity = this.maxConcurrent(engine);
          const captionPriority = (ROOT.SchedulePriority && ROOT.SchedulePriority.CAPTION) || 100;
          const limit =
            queue[best].priority >= captionPriority ? capacity : Math.max(1, capacity - (engine.reserveSlots??1));
          if ((engine._pqInFlight || 0) >= limit) break;

          const item = queue.splice(best, 1)[0];
          if (item.valid?.() === false) { item.reject(new Error("Cancelled")); continue; }
          const elapsed = Date.now() - (engine.lastRequestAt || 0);
          let waitMs = Math.max(0, (engine.minIntervalMs || 0) - elapsed);
          waitMs += this.jitter(engine) || 0;
          if (waitMs > 0) await sleep(waitMs);
          if (item.valid?.() === false) { item.reject(new Error("Cancelled")); continue; }
          engine.lastRequestAt = Date.now();
          engine._pqInFlight = (engine._pqInFlight || 0) + 1;
          Promise.resolve()
            .then(() => execute(item))
            .then(item.resolve, item.reject)
            .then(() => {
              engine._pqInFlight -= 1;
              this._pump(engine);
            });
        }
      } finally {
        engine._pqPumping = false;
      }
    },
  };

  // A failed group comes back as nulls with partialFailure set; only all groups failing throws.
  ROOT.runEngineGroups = async function runEngineGroups(groups, runGroup) {
    const output = [];
    let failed = 0;
    let lastError = null;
    for (const group of groups) {
      try {
        const translated = await runGroup(group);
        for (let i = 0; i < group.length; i += 1) {
          output.push(Array.isArray(translated) && translated[i] ? translated[i] : null);
        }
      } catch (error) {
        failed += 1;
        lastError = error;
        for (let i = 0; i < group.length; i += 1) output.push(null);
      }
    }
    if (failed && failed === groups.length) throw lastError;
    if (failed) output.partialFailure = true;
    return output;
  };

  ROOT.fromSettledResults = function fromSettledResults(settled) {
    const output = settled.map((result) => (result.status === "fulfilled" ? result.value || null : null));
    const rejected = settled.filter((result) => result.status === "rejected");
    if (rejected.length && rejected.length === settled.length) throw rejected[0].reason;
    if (rejected.length) output.partialFailure = true;
    return output;
  };

  ROOT.RateGovernor = RateGovernor;
  ROOT.SchedulePriority = { CAPTION_URGENT: 110, CAPTION: 100, VISIBLE: 20, NEAR: 10, DEFAULT: 0 };
})();
