// Reversible, counted DOM filtering. Generic and site-specific EasyList
// selectors are resolved by the service worker for the sender's own host.
(()=>{
  if(globalThis.__shieldBlockCosmeticRunning)return;
  globalThis.__shieldBlockCosmeticRunning=true;
  const host=location.hostname.toLowerCase(),match=d=>host===d||host.endsWith('.'+d);
  const dedicated=['youtube.com','youtu.be','twitch.tv','kick.com','netflix.com','hulu.com','primevideo.com','disneyplus.com','peacocktv.com','paramountplus.com','max.com','hbomax.com','tubitv.com','tubi.tv','pluto.tv','crunchyroll.com','dailymotion.com','rumble.com','vimeo.com','plex.tv','fubo.tv','sling.com','tv.apple.com'];
  const activeAttr='data-shieldblock-cosmetic-active',marker='data-shieldblock-cosmetic-hidden';
  const state=globalThis.__shieldBlockCosmeticState={active:false,ready:false,hidden:0};
  const sensitive='[role="dialog"],dialog,[aria-modal="true"],[class*="paywall" i],[id*="paywall" i],[class*="subscription-wall" i],[id*="subscription-wall" i],[class*="login-modal" i],[id*="login-modal" i]';
  const player='video,audio,canvas,object,embed,[role="application"],[data-player],.video-js,.jwplayer,.html5-video-player,#dv-web-player,.webPlayerSDKContainer';
  const structural='html,body,main,article,nav,header,footer,form,input,select,textarea,option,[role="main"],[role="navigation"],[role="banner"],[role="contentinfo"]';
  const adFrame=el=>{
    const id=el.id||'',title=(el.getAttribute('title')||'').trim();
    if(/^google_ads_iframe_/i.test(id)||/^(?:ad|advertisement|advertising)$/i.test(title))return true;
    try{const h=new URL(el.getAttribute('src')||'',location.href).hostname;return ['doubleclick.net','googlesyndication.com','googleadservices.com','amazon-adsystem.com','adnxs.com','rubiconproject.com'].some(d=>h===d||h.endsWith('.'+d));}catch{return false;}
  };
  const protectedNode=el=>{
    if(!el||el.matches(structural+','+player)||el.closest(sensitive+','+player))return true;
    if(el.querySelector(sensitive+','+player+',main,article,nav,form,input[type="password"],[autocomplete="cc-number"]'))return true;
    if(el.matches('iframe'))return !adFrame(el);
    for(const iframe of el.querySelectorAll('iframe'))if(!adFrame(iframe))return true;
    return false;
  };
  const visible=el=>{
    if(!el.isConnected||!el.getClientRects().length||el.closest('[hidden],[aria-hidden="true"]'))return false;
    const css=getComputedStyle(el);return css.display!=='none'&&css.visibility!=='hidden'&&css.visibility!=='collapse'&&css.opacity!=='0';
  };
  const safeMatch=(el,s)=>{try{return el.matches(s);}catch{return false;}};
  let prefs={},rulesReady=false,enabled=false,observer=null,timer=null,lastScan=0,requestSerial=0;
  let simpleIds=new Map(),simpleClasses=new Map(),complex=[],hidden=new Map();
  const streaming=()=>dedicated.some(match)||match('amazon.com')&&(/\/(?:gp\/video|video|Amazon-Video)(?:\/|$)/i.test(location.pathname)||document.querySelector('#dv-web-player,.webPlayerSDKContainer'));
  const add=(m,k,s)=>{if(!m.has(k))m.set(k,[]);m.get(k).push(s);};
  function prepare(generic,specific){
    simpleIds=new Map();simpleClasses=new Map();complex=[];
    for(const s of new Set([...generic,...specific])){
      const m=s.match(/^(?:[a-z][a-z0-9_-]*)?([.#])([a-zA-Z_][a-zA-Z0-9_-]*)$/);
      if(m)add(m[1]==='#'?simpleIds:simpleClasses,m[2],s);else complex.push(s);
    }
  }
  function clear(){
    for(const el of hidden.keys())el.removeAttribute(marker);
    hidden.clear();state.hidden=0;
    document.documentElement?.removeAttribute(activeAttr);
  }
  function candidates(el,s){
    if(hidden.has(el)||!safeMatch(el,s)||protectedNode(el)||!visible(el))return;
    // Do not count a child already hidden by a parent.
    if(el.parentElement?.closest('['+marker+']'))return;
    el.setAttribute(marker,'');
    if(getComputedStyle(el).display==='none'){hidden.set(el,s);return;}
    el.removeAttribute(marker);
  }
  function scan(){
    timer=null;lastScan=Date.now();
    if(!enabled||!rulesReady||streaming()){clear();state.active=false;return;}
    const root=document.documentElement;if(!root)return;
    root.setAttribute(activeAttr,'');state.active=true;
    // A formerly matched ad container may become real content or a player.
    for(const [el,s] of hidden){
      if(!el.isConnected||!safeMatch(el,s)||protectedNode(el)||getComputedStyle(el).display!=='none'){el.removeAttribute(marker);hidden.delete(el);}
    }
    // Fast path: only inspect IDs/classes present in the document, rather
    // than running thousands of generic selector queries for every mutation.
    for(const el of document.querySelectorAll('[id],[class]')){
      const list=simpleIds.get(el.id)||[];
      for(const s of list)candidates(el,s);
      for(const cls of el.classList||[])for(const s of simpleClasses.get(cls)||[])candidates(el,s);
    }
    // Complex selectors are queried in batches to minimize DOM traversals.
    for(let i=0;i<complex.length;i+=64){
      const chunk=complex.slice(i,i+64);
      try{
        for(const el of document.querySelectorAll(chunk.join(','))){
          const s=chunk.find(x=>safeMatch(el,x));if(s)candidates(el,s);
        }
      }catch{
        for(const s of chunk)try{for(const el of document.querySelectorAll(s))candidates(el,s);}catch{}
      }
    }
    state.hidden=hidden.size;
  }
  function schedule(){
    if(!enabled||!rulesReady||timer!==null)return;
    timer=setTimeout(scan,Math.max(30,650-(Date.now()-lastScan)));
  }
  function update(){
    enabled=prefs.enabled!==false&&prefs.cosmeticFiltering!==false&&![...(prefs.allowSites||[]),...(prefs.compatSites||[])].some(match)&&!dedicated.some(match);
    if(!enabled){if(timer!==null)clearTimeout(timer);timer=null;observer?.disconnect();observer=null;state.active=false;clear();return;}
    if(!observer){
      observer=new MutationObserver(schedule);
      observer.observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['id','class','hidden','aria-hidden','style','src']});
    }
    if(!rulesReady)void loadRules();else schedule();
  }
  async function loadRules(){
    const serial=++requestSerial;
    try{
      const r=await chrome.runtime.sendMessage({type:'cosmeticRules'});
      if(serial!==requestSerial||!r?.ok||!Array.isArray(r.generic)||!Array.isArray(r.specific))return;
      clear();prepare(r.generic,r.specific);rulesReady=true;state.ready=true;schedule();
    }catch{}
  }
  let revision=0;
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area!=='local')return;
    if(changes.prefs){revision++;prefs=changes.prefs.newValue||{};update();}
    if(changes.filterInfo){rulesReady=false;state.ready=false;requestSerial++;if(enabled)void loadRules();}
  });
  const first=revision;
  chrome.storage.local.get('prefs').then(({prefs:p})=>{if(first===revision){prefs=p||{};update();}}).catch(()=>{});
})();
