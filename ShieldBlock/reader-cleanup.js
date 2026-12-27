// ShieldBlock 1.9: dismiss clearly identified marketing/advertising overlays
// using the site's own visible dismissal control. Never remove a paywall,
// manipulate cookies/access checks, or hide an ambiguous overlay.
(()=>{
  if(globalThis.__shieldBlockReaderRunning)return;
  globalThis.__shieldBlockReaderRunning=true;
  const host=location.hostname.toLowerCase();
  const state=globalThis.__shieldBlockPopupState={active:false,attempts:0};
  const articleSelector='article,main [itemprop="articleBody"],[role="main"] [itemprop="articleBody"]';
  const tokens=[
    'subscription-modal','subscribe-modal','newsletter-modal','subscription-popup',
    'subscribe-popup','newsletter-popup','subscription-overlay','subscribe-overlay',
    'newsletter-overlay','promo-modal','promo-popup','promotion-modal','promotion-popup',
    'marketing-modal','marketing-popup','special-offer-popup','discount-popup','offer-modal',
    'ad-modal','ad-popup','ad-overlay','advertisement-modal','advertisement-popup','advertisement-overlay',
    'interstitial-ad','fullscreen-ad','full-screen-ad','ad-interstitial','interstitial-advertisement','fullscreen-advertisement','paywall'
  ];
  const candidateSelector=[
    'dialog[open]','[role="dialog"]','[role="alertdialog"]','[aria-modal="true"]',
    ...tokens.flatMap(t=>['class','id','data-testid','data-modal'].map(attr=>'['+attr+'*="'+t+'" i]'))
  ].join(',');
  const controls='button,[role="button"],input[type="button"],a[href="#"]';
  const playerSelector='video,audio,iframe,canvas,object,embed,.video-js,.jwplayer,.vjs-player,.html5-video-player,[data-player],[role="application"]';
  const promoWords=/\b(?:newsletter|mailing list|subscribe|subscription|sign up|signup|join our|special offer|limited.time offer|exclusive offer|promo(?:tion)?|discount|coupon|save \d+%|\d+% off|support our journalism|support our work|membership|become a member)\b/i;
  const promoMarker=/(?:newsletter|subscri(?:be|ption)|promo(?:tion)?|marketing|discount|special.offer|offer)[-_ ](?:modal|popup|overlay|dialog|interstitial)/i;
  const adMarker=/(?:^|[\s_-])(?:ad|advertisement)[-_ ](?:modal|popup|overlay|interstitial)|(?:interstitial|full[-_ ]?screen)[-_ ](?:ad|advertisement)(?:\b|_)/i;
  const adWords=/\b(?:advertisement|sponsored(?: content| message| by)?|paid promotion|close (?:this )?ad(?:vertisement)?|skip (?:this )?ad(?:vertisement)?)\b/i;
  const paidRestriction=/\b(?:paywall|subscriber[- ]only|subscribers only|members only|exclusive to (?:our |paid )?(?:subscribers|members)|(?:available|accessible) only to (?:paid )?(?:subscribers|members)|(?:only|exclusively) (?:for|available to) (?:paid )?(?:subscribers|members)|paid (?:subscription|membership) required|subscription required|(?:subscribe|purchase a subscription|become a subscriber) to (?:continue|read|access|unlock|view|watch)|(?:sign|log) in to (?:continue|read|access|unlock|view|watch)|(?:free article|reading|article|monthly) limit(?: reached)?|(?:reached|used up) your .*?(?:free articles|reading limit)|unlock (?:this|the|full) (?:article|story|content)|(?:this|the full) (?:article|story|content) (?:is )?(?:restricted|reserved) (?:to|for)|already a (?:print )?subscriber\??\s*(?:activate|log|sign))\b/i;
  const sensitive=/\b(?:cookie consent|cookie preferences|accept cookies|privacy choices|manage consent|payment information|credit card|billing address|checkout|verify your age|age verification|security verification|two.factor|authentication code|captcha|sign in|log in|sign out|log out|account settings|unsaved changes|delete account|confirm (?:purchase|payment|order|deletion)|terms (?:of service|and conditions)|emergency alert)\b/i;
  const sensitiveInputs='input[type="password"],input[autocomplete="cc-number"],input[autocomplete="one-time-code"],input[autocomplete="current-password"],input[autocomplete="new-password"]';
  const paywallMarker='[class*="paywall" i],[id*="paywall" i],[data-testid*="paywall" i],[data-paywall="true" i]';
  const dismiss=/^(?:close(?: (?:this )?(?:ad(?:vertisement)?|offer|dialog|modal|popup|window|overlay|message))?|dismiss(?: (?:this )?(?:ad(?:vertisement)?|offer|dialog|modal|popup|message))?|no[ ,]*thanks|not now|maybe later|remind me later|skip (?:this )?(?:ad(?:vertisement)?|offer)|continue without (?:subscribing|signing up)|×|✕|✖|x)[.!]?$/i;
  const articleDismiss=/^(?:continue reading|read the article)[.!]?$/i;
  const clean=s=>String(s||'').replace(/\s+/g,' ').trim();
  let observer=null,timer=null,revision=0;
  const attempted=new Set();
  const safeClick=new Set();
  function visible(el,requireViewport=true){
    if(!el||!el.isConnected||el.closest('[hidden],[inert],[aria-hidden="true"]')||!el.getClientRects().length)return false;
    const css=getComputedStyle(el),rect=el.getBoundingClientRect();
    return css.visibility!=='hidden'&&css.display!=='none'&&Number(css.opacity)!==0&&rect.width>0&&rect.height>0&&(!requireViewport||(rect.right>0&&rect.bottom>0&&rect.left<window.innerWidth&&rect.top<window.innerHeight));
  }
  function identity(el){return ['class','id','data-testid','data-modal'].map(n=>el.getAttribute(n)||'').join(' ');}
  function wording(el){return clean([el.getAttribute('aria-label'),el.getAttribute('title'),el.innerText].filter(Boolean).join(' ')).slice(0,8000);}
  function declaresPaidContent(){
    const stack=[];
    for(const el of Array.from(document.querySelectorAll('script[type="application/ld+json"]')).slice(0,30)){
      try{if(el.textContent.length<300000)stack.push(JSON.parse(el.textContent));}catch{}
    }
    let budget=4000;
    while(stack.length&&budget--){
      const value=stack.pop();if(!value||typeof value!=='object')continue;
      const flag=value.isAccessibleForFree;
      if(flag===false||String(flag).toLowerCase()==='false')return true;
      for(const v of Object.values(value))if(v&&typeof v==='object')stack.push(v);
    }
    return false;
  }
  function hasArticle(){
    return [...document.querySelectorAll(articleSelector)].slice(0,12).some(article=>{
      const paragraphs=[...article.querySelectorAll('p')].slice(0,100).filter(p=>visible(p,false)&&clean(p.innerText).length>=70);
      return paragraphs.length>=3&&paragraphs.reduce((n,p)=>n+clean(p.innerText).length,0)>=500;
    });
  }
  function modalLike(el){
    if(el.matches('dialog[open],[role="dialog"],[role="alertdialog"],[aria-modal="true"]'))return true;
    const pos=getComputedStyle(el).position;
    return pos==='fixed'||pos==='absolute'||pos==='sticky';
  }
  function isPlaybackActive(){
    if(document.fullscreenElement||document.pictureInPictureElement)return true;
    return [...document.querySelectorAll('video,audio')].slice(0,50).some(media=>!media.paused&&!media.ended&&media.readyState>=2&&(media.tagName==='AUDIO'||visible(media)));
  }
  function eligible(modal){
    if(!visible(modal)||!modalLike(modal)||modal.closest(playerSelector)||modal.querySelector(playerSelector))return false;
    const text=wording(modal),name=identity(modal);
    const focused=document.activeElement;
    if(focused&&modal.contains(focused)&&focused.matches('input,textarea,[contenteditable="true"]')&&clean(focused.value||focused.textContent))return false;
    if(modal.closest(paywallMarker)||modal.querySelector(paywallMarker)||paidRestriction.test(text)||sensitive.test(text)||modal.querySelector(sensitiveInputs))return false;
    // A clear marketing phrase or an explicit promotional container is needed;
    // a generic "Close" on a normal dialog is never sufficient evidence.
    const dedicatedAdControl=[...modal.querySelectorAll(controls)].slice(0,50).some(b=>/^(?:close|dismiss|skip) (?:this )?ad(?:vertisement)?[.!]?$/i.test(clean(b.getAttribute('aria-label')||b.getAttribute('title')||b.innerText||b.value)));
    return (promoWords.test(text)&&(promoMarker.test(name)||/\b(?:newsletter|mailing list|special offer|discount|coupon|limited.time offer|sign up for (?:updates|news|offers)|subscribe and save|\d+% off)\b/i.test(text)||hasArticle()))
      ||((adWords.test(text)||dedicatedAdControl)&&adMarker.test(name))
      ||(/^(?:advertisement|sponsored(?: content| message)?)$/i.test(clean(modal.getAttribute('aria-label')))&&adWords.test(text));
  }
  function safeControl(button){
    if(!visible(button)||button.disabled||button.getAttribute('aria-disabled')==='true'||button.closest('[disabled],[aria-disabled="true"]')||getComputedStyle(button).pointerEvents==='none')return false;
    const type=clean(button.getAttribute('type')).toLowerCase();
    if(type==='submit'||type==='reset'||(button.closest('form')&&type!=='button'))return false;
    if(button.tagName==='A'&&button.getAttribute('href')!=='#')return false;
    if(button.closest(playerSelector)||button.hasAttribute('download')||button.hasAttribute('formaction'))return false;
    const rect=button.getBoundingClientRect();
    const hit=document.elementFromPoint(Math.max(0,Math.min(window.innerWidth-1,(rect.left+rect.right)/2)),Math.max(0,Math.min(window.innerHeight-1,(rect.top+rect.bottom)/2)));
    if(!hit||!button.contains(hit))return false;
    const label=clean(button.getAttribute('aria-label')||button.getAttribute('title')||button.innerText||button.textContent||button.value);
    return dismiss.test(label)||(articleDismiss.test(label)&&hasArticle());
  }
  function scan(){
    if(!state.active||document.hidden)return;
    if(isPlaybackActive())return;
    const candidates=[...document.querySelectorAll(candidateSelector)].slice(0,50);
    for(const button of safeClick)if(!button.isConnected||!visible(button))safeClick.delete(button);
    for(const el of attempted)if(!el.isConnected||!visible(el)||!candidates.includes(el))attempted.delete(el);
    if(!candidates.length||declaresPaidContent())return;
    // If a visible subscription gate exists, don't interfere anywhere on the page.
    if(candidates.some(el=>visible(el)&&(el.matches(paywallMarker)||paidRestriction.test(wording(el)))))return;
    // Innermost candidates first; mark related candidates so a nested overlay
    // cannot cause repeated clicks on the same control.
    for(const modal of candidates.reverse()){
      if(attempted.has(modal)||!eligible(modal))continue;
      for(const button of [...modal.querySelectorAll(controls)].slice(0,50)){
        if(safeClick.has(button)||!safeControl(button))continue;
        safeClick.add(button);
        for(const related of candidates)if(related.contains(button))attempted.add(related);
        button.click();state.attempts++;
        schedule();
        return;
      }
    }
  }
  function schedule(){
    if(timer!==null||!state.active)return;
    timer=setTimeout(()=>{timer=null;scan();},450);
  }
  function apply(prefs){
    prefs=prefs||{};
    state.active=prefs.enabled!==false&&prefs.readerCleanup!==false&&![...(prefs.allowSites||[]),...(prefs.compatSites||[])].some(d=>host===d||host.endsWith('.'+d));
    if(state.active){
      if(!observer){
        observer=new MutationObserver(schedule);
        observer.observe(document.documentElement,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['open','role','aria-modal','aria-label','class','style','hidden','disabled','aria-disabled']});
        document.addEventListener('fullscreenchange',schedule);
        document.addEventListener('visibilitychange',schedule);
        document.addEventListener('pause',schedule,true);
        document.addEventListener('ended',schedule,true);
      }
      schedule();
    }else{
      observer?.disconnect();observer=null;
      document.removeEventListener('fullscreenchange',schedule);
      document.removeEventListener('visibilitychange',schedule);
      document.removeEventListener('pause',schedule,true);
      document.removeEventListener('ended',schedule,true);
      if(timer!==null){clearTimeout(timer);timer=null;}
      attempted.clear();safeClick.clear();
    }
  }
  // A newer storage notification wins over an earlier asynchronous initial read.
  chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.prefs){revision++;apply(changes.prefs.newValue);}});
  const initialRevision=revision;
  chrome.storage.local.get('prefs').then(({prefs})=>{if(revision===initialRevision)apply(prefs);}).catch(()=>{});
})();
